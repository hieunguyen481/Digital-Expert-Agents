#!/usr/bin/env python3
"""Kiểm sau khi nạp seed v9: đọc DB (SQL chỉ đọc, viết lại bằng tay theo truy vấn của MCP, không import mã engine),
tính lại tổng cấp tín dụng, LTV, DSCR, đòn bẩy, tuổi/nhóm CIC, AML, tài khoản, tiền về rồi so với oracle_facts_v9.json.
Lệch bất kỳ -> mã thoát 1. Chạy:  python3 agent_engine/scripts/benchmark/v9/verify_db.py [--sample 10]
"""
from __future__ import annotations

import argparse
import json
import random
import subprocess
from fractions import Fraction as F
from pathlib import Path

HERE = Path(__file__).resolve().parent
FACTS = json.loads((HERE / "oracle_facts_v9.json").read_text())
SPECS = {s["id"]: s for s in json.loads((HERE / "case_specs_v9.json").read_text())["cases"]}

SQL = r"""
WITH c AS (
  SELECT n, ('56000000-0000-4000-8000-' || lpad(n::text,6,'0') || '000000')::uuid AS cust,
            ('75000000-0000-4000-8000-' || lpad(n::text,6,'0') || '000000')::uuid AS loan
  FROM generate_series(%(lo)s, %(hi)s) n),
exposed AS (
  SELECT c.n, c.cust AS customer_id FROM c
  UNION SELECT c.n, cu.id FROM c JOIN credit.case_related_party r ON r.loan_application_id = c.loan AND r.status='CONFIRMED'
        JOIN customer.customer cu ON cu.party_id = r.party_id)
SELECT json_agg(row_to_json(x)) FROM (
SELECT c.n,
  (SELECT coalesce(sum(a.outstanding_principal),0) FROM credit.loan_account a JOIN credit.loan_application ap ON ap.id=a.loan_application_id
     WHERE ap.primary_customer_id IN (SELECT customer_id FROM exposed e WHERE e.n=c.n) AND ap.id <> c.loan
       AND a.status NOT IN ('CLOSED','SETTLED','PAID_OFF','CANCELLED'))
  + (SELECT coalesce(sum(x.amount),0) FROM credit.customer_exposure x WHERE x.customer_id IN (SELECT customer_id FROM exposed e WHERE e.n=c.n)
       AND x.as_of_date = (SELECT max(l.as_of_date) FROM credit.customer_exposure l WHERE l.customer_id=x.customer_id AND l.exposure_type=x.exposure_type))
    AS existing_bank,
  la.requested_amount AS amount,
  (SELECT sum(coalesce(col.appraised_value, col.eligible_value, col.declared_value)) FROM credit.collateral col
     WHERE col.owner_party_id = cu.party_id AND col.ownership_verification_status='VERIFIED') AS coll_verified,
  (SELECT count(*) FROM credit.collateral col WHERE col.owner_party_id = cu.party_id) AS coll_n,
  f.revenue, f.ebitda, f.total_debt,
  (SELECT ef.value_number FROM document.extracted_field ef JOIN document.document_version v ON v.id=ef.document_version_id
     JOIN document.document d ON d.id=v.document_id WHERE d.owner_party_id=cu.party_id AND ef.field_name='dscr') AS dscr_rec,
  (SELECT sum(abs(ef.value_number)) FROM document.extracted_field ef JOIN document.document_version v ON v.id=ef.document_version_id
     JOIN document.document d ON d.id=v.document_id WHERE d.owner_party_id=cu.party_id AND ef.field_name IN ('prin','int')) AS service,
  (SELECT current_date - r.report_as_of_date FROM banking.credit_report r WHERE r.customer_id=c.cust ORDER BY requested_at DESC LIMIT 1) AS cic_age,
  (SELECT (r.risk_summary->>'debt_group')::int FROM banking.credit_report r WHERE r.customer_id=c.cust ORDER BY requested_at DESC LIMIT 1) AS cic_group,
  (SELECT coalesce(sum(fc.outstanding_balance),0) FROM banking.credit_report r JOIN banking.credit_facility fc ON fc.credit_report_id=r.id
     WHERE r.customer_id=c.cust) AS cic_total,
  (SELECT coalesce(sum(o.outstanding_balance),0) FROM credit.existing_obligation o WHERE o.party_id=cu.party_id) AS other_tctd,
  (SELECT k.sanction_status FROM customer.kyc_assessment k WHERE k.customer_id=c.cust ORDER BY assessment_date DESC LIMIT 1) AS kyc,
  EXISTS (SELECT 1 FROM banking.account_holder h WHERE h.party_id=cu.party_id) AS account,
  (SELECT sum(s.total_inflow) FROM banking.account_monthly_summary s JOIN banking.account_holder h ON h.account_id=s.account_id
     WHERE h.party_id=cu.party_id AND s.year_month > (SELECT max(year_month) FROM banking.account_monthly_summary) - interval '12 months') AS inflow,
  o.industry_code
FROM c JOIN customer.customer cu ON cu.id=c.cust JOIN customer.organization_profile o ON o.party_id=cu.party_id
JOIN credit.loan_application la ON la.id=c.loan
LEFT JOIN credit.sme_financial_year f ON f.customer_id=c.cust ORDER BY c.n) x;
"""


def q(v) -> F:
    return F(str(v)) if v is not None else F(0)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sample", type=int, default=0, help="chỉ in chi tiết k ca ngẫu nhiên (vẫn kiểm cả 100)")
    a = ap.parse_args()
    out = subprocess.run(["docker", "exec", "-i", "bank-ai-workbench-postgres-1", "psql", "-U", "postgres", "-d", "bank_ai",
                          "-At"], input=SQL % {"lo": 101, "hi": 200}, capture_output=True, text=True, check=True).stdout
    rows = {r["n"]: r for r in json.loads(out.strip())}
    bad = []
    detail = []
    for cid, f in FACTS.items():
        s = SPECS[cid]
        r = rows[s["n"]]
        T = q(r["existing_bank"]) + q(r["amount"])
        chk = {"total": (T, F(f["total"])), "other_tctd": (q(r["other_tctd"]), F(f["other_tctd"]))}
        tier = 1 if T <= 20 * 10 ** 9 else 2 if T <= 100 * 10 ** 9 else 3
        chk["tier"] = (tier, f["tier"])
        ltv = q(r["amount"]) / q(r["coll_verified"]) if r["coll_verified"] else None
        chk["ltv"] = (ltv and round(float(ltv), 6), f["ltv"] and round(f["ltv"], 6))
        if r["ebitda"] is not None:
            comp = q(r["ebitda"]) / q(r["service"])
            used = min(q(r["dscr_rec"]), comp)
            lev = (max(q(r["total_debt"]), q(r["cic_total"])) + q(r["amount"])) / q(r["ebitda"])
            chk["dscr"] = (round(float(used), 6), round(f["dscr"], 6))
            chk["lev"] = (round(float(lev), 6), round(f["lev"], 6))
            if r["account"]:
                chk["inflow_ratio"] = (round(float(q(r["inflow"]) / q(r["revenue"])), 3), round(f["inflow_ratio"], 3))
        else:
            chk["fin_present"] = (False, f["fin_present"])
        chk["cic_age"] = (r["cic_age"], f["cic_age"])
        chk["cic_group"] = (max(r["cic_group"] or 0, 0) or None, f["cic_group"])
        chk["kyc"] = (r["kyc"], f["kyc"])
        chk["account"] = (r["account"], f["account"])
        chk["coll_n"] = (r["coll_n"], len(s["collateral"]))
        chk["industry"] = (r["industry_code"], s["industry_code"])
        for k, (db, orc) in chk.items():
            if db != orc:
                bad.append(f"{cid} {k}: DB={db} oracle={orc}")
        detail.append((cid, {k: v[0] for k, v in chk.items()}))
    if a.sample:
        for cid, d in random.Random(9).sample(detail, a.sample):
            fmt = {k: (float(v) / 1e9 if isinstance(v, F) and k in ("total", "other_tctd") else v) for k, v in d.items()}
            print(cid, json.dumps({k: (float(v) if isinstance(v, F) else v) for k, v in fmt.items()}, ensure_ascii=False))
    print(f"kiểm {len(FACTS)} ca: {len(bad)} lệch")
    for b in bad[:30]:
        print(" -", b)
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
