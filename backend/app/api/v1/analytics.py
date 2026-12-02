"""Phân tích danh mục (EDA) cho Trưởng phòng: chỉ số đã gộp, không tên khách, không mã hồ sơ.

Chỉ vai ``credit_manager`` (quyết định 02/12/2026: Quản trị không xem, giữ Q-J). Truy vấn chạy dưới RLS của
người gọi nên chỉ gồm hồ sơ thuộc phòng của Trưởng phòng (Q-D2).
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends

from app.api.dependencies import SessionDep
from app.auth.dependencies import require_permissions
from app.auth.principal import CurrentPrincipal
from app.exceptions import AuthorizationError
from app.repositories.base import fetch_all, fetch_one
from app.schemas.common import APIModel

router = APIRouter(prefix="/analytics", tags=["analytics"])
ReaderDep = Annotated[CurrentPrincipal, Depends(require_permissions("loan:read"))]

# Khoảng số tiền đề nghị, đơn vị tỷ đồng: [cận dưới, cận trên).
AMOUNT_BUCKETS: list[tuple[str, float, float | None]] = [
    ("< 1", 0, 1), ("1–2", 1, 2), ("2–5", 2, 5), ("5–10", 5, 10),
    ("10–20", 10, 20), ("20–50", 20, 50), ("50–100", 50, 100), ("≥ 100", 100, None),
]


class Count(APIModel):
    key: str
    n: int


class OpenSteps(APIModel):
    open: int
    overdue: int
    paused: int


class StepLoad(APIModel):
    key: str
    open: int
    overdue: int


class DayCount(APIModel):
    day: str
    key: str
    n: int


class AmountCount(APIModel):
    key: str
    n: int
    amount_vnd: float


class PortfolioAnalytics(APIModel):
    total: int
    total_amount_vnd: float
    median_amount_vnd: float | None
    by_status: list[Count]
    amount_buckets: list[Count]
    by_term: list[Count]
    by_tier: list[Count]
    by_industry: list[AmountCount]
    decisions: list[Count]
    open_steps: OpenSteps
    open_flags: list[Count]
    steps_by_code: list[StepLoad]
    daily_decisions: list[DayCount]


def _counts(rows: list[dict]) -> list[Count]:
    return [Count(key=str(r["key"]), n=int(r["n"])) for r in rows]


@router.get("/portfolio", response_model=PortfolioAnalytics, operation_id="analytics_portfolio")
async def portfolio(principal: ReaderDep, session: SessionDep) -> PortfolioAnalytics:
    if "credit_manager" not in principal.roles:
        raise AuthorizationError("ANALYTICS_MANAGER_ONLY", "Chỉ Trưởng phòng xem được trang Phân tích.")

    head = await fetch_one(
        session,
        """
        SELECT COUNT(*) AS total, COALESCE(SUM(requested_amount), 0) AS total_amount,
               percentile_cont(0.5) WITHIN GROUP (ORDER BY requested_amount) AS median_amount
        FROM credit.loan_application
        """,
    )
    by_status = await fetch_all(
        session, "SELECT status AS key, COUNT(*) AS n FROM credit.loan_application GROUP BY 1 ORDER BY 2 DESC")
    cases = " ".join(
        f"WHEN requested_amount >= {lo * 1e9:.0f}" + (f" AND requested_amount < {hi * 1e9:.0f}" if hi else "")
        + f" THEN '{label}'"
        for label, lo, hi in AMOUNT_BUCKETS
    )
    amount_rows = await fetch_all(
        session, f"SELECT CASE {cases} END AS key, COUNT(*) AS n FROM credit.loan_application GROUP BY 1")
    got = {r["key"]: int(r["n"]) for r in amount_rows}
    by_term = await fetch_all(
        session,
        "SELECT requested_term_months::text AS key, COUNT(*) AS n FROM credit.loan_application "
        "GROUP BY requested_term_months ORDER BY requested_term_months",
    )
    by_tier = await fetch_all(
        session,
        "SELECT COALESCE(approval_tier::text, '') AS key, COUNT(*) AS n FROM credit.loan_application "
        "GROUP BY 1 ORDER BY 1",
    )
    by_industry = await fetch_all(
        session,
        """
        SELECT COALESCE(op.industry_code, '') AS key, COUNT(*) AS n, COALESCE(SUM(la.requested_amount), 0) AS amount
        FROM credit.loan_application AS la
        JOIN customer.customer AS c ON c.id = la.primary_customer_id
        LEFT JOIN customer.organization_profile AS op ON op.party_id = c.party_id
        GROUP BY 1 ORDER BY 2 DESC
        """,
    )
    decisions = await fetch_all(
        session,
        """
        SELECT d.decision_type AS key, COUNT(*) AS n
        FROM credit.loan_decision AS d
        JOIN credit.loan_application AS la ON la.id = d.loan_application_id
        GROUP BY 1 ORDER BY 2 DESC
        """,
    )
    steps = await fetch_one(
        session,
        """
        SELECT COUNT(*) FILTER (WHERE s.paused_at IS NULL OR s.resumed_at IS NOT NULL) AS open,
               COUNT(*) FILTER (WHERE (s.paused_at IS NULL OR s.resumed_at IS NOT NULL)
                                AND s.due_at < CURRENT_TIMESTAMP) AS overdue,
               COUNT(*) FILTER (WHERE s.paused_at IS NOT NULL AND s.resumed_at IS NULL) AS paused
        FROM credit.case_step AS s
        JOIN credit.loan_application AS la ON la.id = s.loan_application_id
        WHERE s.completed_at IS NULL
        """,
    )
    flags = await fetch_all(
        session,
        """
        SELECT f.severity AS key, COUNT(*) AS n
        FROM credit.case_flag AS f
        JOIN credit.loan_application AS la ON la.id = f.loan_application_id
        WHERE f.status = 'OPEN' AND f.code NOT LIKE 'EXCEPTION:%'
        GROUP BY 1
        """,
    )
    step_rows = await fetch_all(
        session,
        """
        SELECT s.step_code AS key,
               COUNT(*) FILTER (WHERE s.paused_at IS NULL OR s.resumed_at IS NOT NULL) AS open,
               COUNT(*) FILTER (WHERE (s.paused_at IS NULL OR s.resumed_at IS NOT NULL)
                                AND s.due_at < CURRENT_TIMESTAMP) AS overdue
        FROM credit.case_step AS s
        JOIN credit.loan_application AS la ON la.id = s.loan_application_id
        WHERE s.completed_at IS NULL
        GROUP BY 1
        """,
    )
    daily_decisions = await fetch_all(
        session,
        """
        SELECT to_char((d.decision_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day, d.decision_type AS key,
               COUNT(*) AS n
        FROM credit.loan_decision AS d
        JOIN credit.loan_application AS la ON la.id = d.loan_application_id
        GROUP BY 1, 2 ORDER BY 1
        """,
    )
    head = head or {}
    steps = steps or {}
    return PortfolioAnalytics(
        total=int(head.get("total") or 0),
        total_amount_vnd=float(head.get("total_amount") or 0),
        median_amount_vnd=float(head["median_amount"]) if head.get("median_amount") is not None else None,
        by_status=_counts(by_status),
        amount_buckets=[Count(key=label, n=got.get(label, 0)) for label, _lo, _hi in AMOUNT_BUCKETS],
        by_term=_counts(by_term),
        by_tier=_counts(by_tier),
        by_industry=[AmountCount(key=str(r["key"]), n=int(r["n"]), amount_vnd=float(r["amount"] or 0)) for r in by_industry],
        decisions=_counts(decisions),
        open_steps=OpenSteps(open=int(steps.get("open") or 0), overdue=int(steps.get("overdue") or 0),
                             paused=int(steps.get("paused") or 0)),
        open_flags=_counts(flags),
        daily_decisions=[DayCount(day=r["day"], key=str(r["key"]), n=int(r["n"])) for r in daily_decisions],
        steps_by_code=[StepLoad(key=str(r["key"]), open=int(r["open"]), overdue=int(r["overdue"])) for r in step_rows],
    )
