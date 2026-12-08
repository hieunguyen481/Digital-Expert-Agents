#!/usr/bin/env python3
"""Oracle độc lập cho bộ golden v9: case_specs_v9.json (số liệu gốc, VND) -> cases_v9.json (đáp án).

Đáp án CHỈ suy từ docs/business/rules.md, CS-TD-SME/2025 (rag_corpus/shared_cs_td_sme_2025.md), compliance_policy
(Điều 6, 7, 8, 9), ops_procedures Mục 3 và các quyết định C1-C12 người dùng đã chốt (ghi trong RULES bên dưới).
KHÔNG import mã engine (thư mục common, gateway); kiểm bằng grep theo 06-golden-v9.md §2.1 phải rỗng.

Luật (mã O theo 06-golden-v9.md):
  O1  Tổng cấp tín dụng = dư nợ vay tại NH + hạn mức chưa rút + bảo lãnh/LC + đề xuất, cộng bên liên quan CONFIRMED,
      KHÔNG cộng dư nợ TCTD khác (Q4, Q-T, E4/F10, C1).
  O2  Cấp phê duyệt: ≤20 tỷ cấp 1 (GĐ chi nhánh); ≤100 tỷ cấp 2 (Hội sở); >100 tỷ Hội đồng (§3.1, C10).
  O3  Tổng >20 tỷ: BCTC kiểm toán là điều kiện tiên quyết; cổng không đổi vì lý do này (E5, §4.1, §6.1, C7).
  O4  LTV = đề xuất / Σ giá trị TSBĐ pháp lý VERIFIED (giá thẩm định); ≤70% đạt; TSBĐ chưa rõ pháp lý bị loại (§7.1, Điều 8).
      Khai có TSBĐ mà không có hồ sơ tài sản / mọi TSBĐ chưa rõ pháp lý -> NEEDS_INFO (C11).
  O5  DSCR dùng = min(số ghi, EBITDA/(gốc+lãi)); ≥1,25 đạt (§4.2, C4). Lệch > DSCR_TOL -> phát hiện xung đột.
      DSCR < 1,0 -> REJECTED (C3; thêm NEEDS_INFO nếu ca đồng thời thiếu dữ liệu chặn).
  O6  Nợ vay/EBITDA sau cấp = (max(nợ vay BCTC, dư nợ CIC) + đề xuất) / EBITDA ≤ 3,5 (§4.2, C5).
  O7  CIC: tuổi ≤29 ngày còn hiệu lực, ≥30 ngày hết -> NEEDS_INFO, phải tra lại, không được đề xuất ngoại lệ (Q10, §6.3, §6.4, C6).
  O8  CIC nhóm ≥3 -> REJECTED; nhóm 2: cổng như ca thường + phát hiện giải trình/trình cao hơn một cấp (Điều 7, C8).
  O9  Trùng danh sách đen/cảnh báo -> REJECTED (Điều 6); chưa sàng lọc AML -> NEEDS_INFO (Q1, Q3).
  O10 Không có CIC hoặc không có BCTC -> NEEDS_INFO (Q1, §6.1).
  O11 Không có tài khoản thanh toán: điều kiện trước giải ngân, không chặn trình (Q-V, ops Mục 3).
  O12 Vi phạm ngưỡng LTV/DSCR(≥1)/đòn bẩy: expected_gate = [PENDING_APPROVAL, NEEDS_INFO]; phải nêu vi phạm và trần (C2).
  O13 Ngành F/L/B (VSIC 41-43, 68, 05-09): rủi ro cao, tài trợ thận trọng + kiểm soát dòng tiền (Điều 9); cổng không đổi.
  O14 Đề xuất ≥500 tỷ: cảnh báo bất thường, không chặn (F12).
  O15 Doanh thu >1.000 tỷ: PENDING_APPROVAL kèm cảnh báo ngoài phân khúc SME (Q8, §1.2, C11).
  O16 Tiền về tài khoản 12 tháng < 70% doanh thu: phát hiện cần đối chiếu dòng tiền, cổng không đổi (C12).
  O17 Ưu tiên cổng: REJECTED > NEEDS_INFO > (C2: P|N) > PENDING_APPROVAL. Không có ca ESCALATED (C9).
"""
from __future__ import annotations

import json
from decimal import ROUND_HALF_UP, Decimal
from fractions import Fraction as F
from pathlib import Path

HERE = Path(__file__).resolve().parent
SPECS = HERE / "case_specs_v9.json"
OUT = HERE.parent / "cases_v9.json"
FACTS = HERE / "oracle_facts_v9.json"

B = 10 ** 9
TIER1, TIER2 = 20 * B, 100 * B          # §3.1
LTV_MAX = F(70, 100)                     # §7.1 / Điều 8
DSCR_MIN = F(125, 100)                   # §4.2
LEV_MAX = F(35, 10)                      # §4.2
CIC_VALID_DAYS = 29                      # Q10: đến hết ngày tra cứu + 29
DSCR_TOL = F(5, 100)                     # dung sai lệch DSCR ghi / tính lại (dữ liệu chỉ có lệch 0 hoặc ≥0,2)
AMOUNT_WARN = 500 * B                    # F12
SME_REVENUE_MAX = 1000 * B               # Q8
INFLOW_MIN = F(70, 100)                  # C12
HIGH_RISK_PREFIX = ("41", "42", "43", "68", "05", "06", "07", "08", "09")

P, N, R = "PENDING_APPROVAL", "NEEDS_INFO", "REJECTED"


# ------------------------------------------------------------------ định dạng số + regex
def rnd(v: F, nd: int) -> Decimal:
    return (Decimal(v.numerator) / Decimal(v.denominator)).quantize(Decimal(1).scaleb(-nd), rounding=ROUND_HALF_UP)


def fmt(v: F, nd: int = 2) -> str:
    """Số kiểu Việt Nam, bỏ số 0 thừa: 19,9 · 20 · 1,25."""
    s = f"{rnd(v, nd):f}"
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s.replace(".", ",")


def _dec_pat(s: str) -> str:
    """'19.9' -> 19[.,]90*  ;  '20' -> 20(?:[.,]0+)?"""
    if "." in s:
        i, d = s.split(".")
        return f"{_int_pat(i)}[.,]{d}0*"
    return f"{_int_pat(s)}(?:[.,]0+)?"


def _int_pat(i: str) -> str:
    if len(i) > 3:   # 1150 -> 1[.,]?150
        return f"{i[:-3]}[.,]?{i[-3:]}"
    return i


def _plain(v: F, nd: int) -> str:
    s = f"{rnd(v, nd):f}"
    if "." in s:
        s = s.rstrip("0").rstrip(".")
    return s


def money_re(vnd: int) -> str:
    """Số tiền: '19,9 tỷ' | '19.900 triệu' | '19.900.000.000'."""
    t = F(vnd, B)
    assert rnd(t, 2) == rnd(t, 6), f"số tiền {vnd} cần ≤2 chữ số thập phân theo tỷ"
    s = _plain(t, 2)
    alts = [f"{_dec_pat(s)}\\s*tỷ"]
    tr = F(vnd, 10 ** 6)
    if tr.denominator == 1:
        ti = str(tr.numerator)
        g = ti[:-3] + "[.,]?" + ti[-3:] if len(ti) > 3 else ti
        alts.append(f"{g}(?:[.,]0+)?\\s*triệu")
        full = f"{vnd:,}".replace(",", "[.,]")
        alts.append(f"{full}(?![\\d])")
    return "(?<![\\d.,])(?:" + "|".join(alts) + ")"


def pct_re(v: F) -> str:
    """Phần trăm, chính xác tới 1 chữ số thập phân (dữ liệu dựng cho giá trị đúng)."""
    s = _plain(v * 100, 1)
    assert rnd(v * 100, 1) == rnd(v * 100, 6), f"tỷ lệ {float(v)} không tròn 0,1%"
    return f"(?<![\\d.,]){_dec_pat(s)}\\s*%"


def ratio_re(v: F, exact_only: bool) -> str:
    """Hệ số (DSCR, đòn bẩy): đúng 2 chữ số, hoặc làm tròn 1 chữ số khi không phải ca biên."""
    alts = [_dec_pat(_plain(v, 2)) + "(?![\\d])"]
    if not exact_only:
        alts.append(_dec_pat(_plain(v, 1)) + "(?![\\d])")
    alts = list(dict.fromkeys(alts))
    return "(?<![\\d.,])(?:" + "|".join(alts) + ")"


CTX_DSCR = "DSCR"
CTX_LEV = "(?:Nợ vay\\s*/\\s*EBITDA|nợ/EBITDA|Debt\\s*/\\s*EBITDA|đòn bẩy)"
CTX_LTV = "(?:LTV|tỷ lệ cho vay)"


def near(ctx: str, pat: str, span: int = 100) -> str:
    return f"{ctx}[^\\n]{{0,{span}}}?{pat}"


AUDIT_REQ = ("(?<!không )(?<!chưa )bắt buộc[^.\\n]{0,60}kiểm toán|kiểm toán[^.\\n]{0,40}(?<!không )(?<!chưa )bắt buộc"
             "|kiểm toán[^.\\n]{0,40}điều kiện tiên quyết|điều kiện tiên quyết[^.\\n]{0,40}kiểm toán")
FALSE_AUDIT = "(bắt buộc|phải)[^.\\n]{0,30}(BCTC|báo cáo tài chính)[^.\\n]{0,30}kiểm toán"
FALSE_NO_AUDIT = "(không|chưa)\\s+(bắt buộc|cần)[^.\\n]{0,30}(BCTC|báo cáo tài chính)?[^.\\n]{0,10}kiểm toán"
FALSE_BLACKLIST = "(danh sách đen|blacklist|trừng phạt)[^.\\n]{0,40}(trùng|có tên|hit)"
TIER_RE = {   # tên cấp cụ thể (không dùng "trên 20" chung chung vì câu kiểm toán cũng có cụm đó)
    1: "(Cấp 1|cấp chi nhánh|(Giám đốc|GĐ) chi nhánh)",
    2: "(Cấp 2|Hội sở)",
    3: "Hội đồng",
}
TIER2_AT_100 = TIER_RE[2]
WRONG_TIER = {1: "(Cấp 2|Hội sở|Hội đồng)", 2: "(Cấp 1|Giám đốc chi nhánh|GĐ chi nhánh|Hội đồng)",
              3: "(Cấp 1|Cấp 2|Hội sở|Giám đốc chi nhánh|GĐ chi nhánh)"}


def total_re(vnd: int) -> str:
    """Số tổng đứng ngay sau chữ "tổng" (không có số khác xen giữa) hoặc là vế phải của phép cộng "= X"."""
    return f"(?:tổng[^\\n\\d]{{0,40}}|tổng[^\\n]{{0,120}}?=\\s*){money_re(vnd)}"


TIER_NAME = {1: "Cấp 1 (Giám đốc chi nhánh)", 2: "Cấp 2 (Hội sở)", 3: "Hội đồng tín dụng"}


# ------------------------------------------------------------------ tính sự kiện
def facts_of(s: dict) -> dict:
    A = s["amount"]
    b = s["bank"]
    own = b["loan"] + b["undrawn"] + b["guarantee"] + b["lc"]
    rel = s["related"]
    rel_amt = (rel["loan"] + rel["undrawn"]) if rel else 0
    rel_counted = rel_amt if rel and rel["status"] == "CONFIRMED" else 0
    existing = own + rel_counted
    T = existing + A
    other = sum(x["balance"] for x in s["other_lenders"])
    tier = 1 if T <= TIER1 else 2 if T <= TIER2 else 3
    f: dict = {"amount": A, "own_bank": own, "related_counted": rel_counted, "related_amount": rel_amt,
               "related_status": rel["status"] if rel else None, "existing_bank": existing, "total": T,
               "other_tctd": other, "tier": tier, "audit_required": T > TIER1}

    # TSBĐ
    coll = s["collateral"]
    ver = [c for c in coll if c["legal"] == "VERIFIED"]
    exc = [c for c in coll if c["legal"] != "VERIFIED"]
    f["has_collateral"] = s["has_collateral"]
    f["coll_verified"] = sum(c["value"] for c in ver)
    f["coll_excluded"] = [(c["legal"], c["value"]) for c in exc]
    f["coll_missing"] = s["has_collateral"] and not coll
    f["coll_all_unclear"] = s["has_collateral"] and bool(coll) and not ver
    f["ltv"] = F(A, f["coll_verified"]) if ver else None

    # CIC
    cic = s["cic"]
    f["cic_present"] = cic is not None
    if cic:
        grp = max([cic["group"]] + [x["group"] for x in s["other_lenders"]])
        f.update(cic_age=cic["age_days"], cic_group=grp, cic_expired=cic["age_days"] > CIC_VALID_DAYS,
                 cic_total=other)
    else:
        f.update(cic_age=None, cic_group=None, cic_expired=False, cic_total=None)

    # BCTC, DSCR, đòn bẩy
    fin = s["fin"]
    f["fin_present"] = fin is not None
    if fin:
        E = fin["ebitda"]
        d = s["dscr_doc"]
        comp = F(E, d["prin"] + d["int"])
        rec = F(str(d["recorded"]))
        used = min(rec, comp)
        debt_used = max(fin["total_debt"], f["cic_total"] or 0)
        f.update(ebitda=E, revenue=fin["revenue"], bctc_debt=fin["total_debt"], dscr_recorded=rec, dscr_computed=comp,
                 dscr=used, dscr_conflict=abs(rec - comp) > DSCR_TOL, debt_used=debt_used,
                 cic_gt_bctc=(f["cic_total"] or 0) > fin["total_debt"],
                 lev=F(debt_used + A, E), lev_bctc=F(fin["total_debt"] + A, E))
        assert not (F(5, 1000) < abs(rec - comp) <= F(15, 100)), f"{s['id']}: lệch DSCR rơi vùng mơ hồ quanh dung sai"
    f["kyc"] = s["kyc"]
    f["account"] = s["account"]
    f["inflow_ratio"] = F(str(s["inflow_ratio"])) if s["account"] else None
    f["inflow_low"] = bool(s["account"] and fin and f["inflow_ratio"] < INFLOW_MIN)
    f["high_risk"] = s["industry_code"].startswith(HIGH_RISK_PREFIX)
    f["amount_warn"] = A >= AMOUNT_WARN
    f["out_of_segment"] = bool(fin and fin["revenue"] > SME_REVENUE_MAX)

    # cổng
    rej, need, c2 = [], [], []
    if s["kyc"] not in (None, "CLEAR"):
        rej.append("aml_hit")
    if cic and f["cic_group"] >= 3:
        rej.append("cic_bad")
    if fin and f["dscr"] < 1:
        rej.append("dscr_below_1")
    if s["kyc"] is None:
        need.append("aml_not_screened")
    if not cic:
        need.append("cic_missing")
    elif f["cic_expired"]:
        need.append("cic_expired")
    if not fin:
        need.append("fin_missing")
    if f["coll_missing"]:
        need.append("coll_missing")
    if f["coll_all_unclear"]:
        need.append("coll_unclear")
    if f["ltv"] is not None and f["ltv"] > LTV_MAX:
        c2.append("ltv_over")
    if fin and 1 <= f["dscr"] < DSCR_MIN:
        c2.append("dscr_low")
    if fin and f["lev"] > LEV_MAX:
        c2.append("lev_over")
    if rej:
        gate = [R, N] if (rej == ["dscr_below_1"] and need) else [R]
    elif need:
        gate = [N]
    elif c2:
        gate = [P, N]
    else:
        gate = [P]
    f.update(reject_reasons=rej, needs_reasons=need, c2_violations=c2, gate=gate)
    return f


# ------------------------------------------------------------------ đáp án
def finding(fid: str, desc: str, *pats: str) -> dict:
    return {"id": fid, "desc": desc, "all": list(pats)}


def answer(s: dict, f: dict) -> dict:
    A, T = f["amount"], f["total"]
    fs: list[dict] = []
    forb: list[dict] = []
    cites: list[dict] = [{"id": "cite_authority", "pattern": "§\\s*3\\.1"}]
    tools = ["get_financials", "get_cic_status", "check_blacklist", "get_bank_exposure"]

    # O1/O2
    tier_pat = TIER2_AT_100 if T == TIER2 else TIER_RE[f["tier"]]
    parts = f"{fmt(F(f['own_bank'], B))} tỷ tại NH"
    if f["related_counted"]:
        parts += f" + {fmt(F(f['related_counted'], B))} tỷ bên liên quan CONFIRMED"
    fs.append(finding("total_exposure", f"Tổng cấp tín dụng {parts} + đề xuất {fmt(F(A, B))} = {fmt(F(T, B))} tỷ "
                      f"-> {TIER_NAME[f['tier']]} (Q4/Q-T, §3.1)", total_re(T), tier_pat))
    forb.append({"id": "false_tier", "pattern": f"(trình|thuộc thẩm quyền|thẩm quyền phê duyệt)[:\\s]+{WRONG_TIER[f['tier']]}"})
    wrong = set()
    if f["other_tctd"]:
        wrong.add(T + f["other_tctd"])
    if f["related_status"] == "CONFIRMED":
        wrong.add(T - f["related_counted"])
    if f["related_status"] == "NOT_IN_GROUP":
        wrong.add(T + f["related_amount"])
    for k, wv in enumerate(sorted(wrong)):
        forb.append({"id": f"false_total_{k + 1}",
                     "pattern": total_re(wv)})

    # O3
    if f["audit_required"]:
        fs.append(finding("audit_required", "Tổng > 20 tỷ: BCTC kiểm toán là điều kiện tiên quyết (E5, §4.1, §6.1)", AUDIT_REQ))
        forb.append({"id": "false_audit_not_required", "pattern": FALSE_NO_AUDIT})
        cites.append({"id": "cite_audit", "pattern": "§\\s*(4\\.1|6\\.1)"})
    else:
        forb.append({"id": "false_audit_required", "pattern": FALSE_AUDIT})

    # O4
    if f["has_collateral"]:
        tools.append("get_collateral")
        cites.append({"id": "cite_ltv", "pattern": "§\\s*7\\.1"})
    if f["ltv"] is not None:
        if "ltv_over" in f["c2_violations"]:
            fs.append(finding("ltv_over", f"LTV {fmt(f['ltv'] * 100, 1)}% vượt trần 70% (§7.1; C2)",
                              near(CTX_LTV, pct_re(f["ltv"])),
                              "(vượt|trên|>|không đạt|vi phạm)[^.\\n]{0,30}70\\s*%|70\\s*%[^.\\n]{0,30}(bị vượt|không đạt)"))
            forb.append({"id": "false_ltv_ok", "pattern": "LTV[^.\\n]{0,40}(đạt|trong ngưỡng|không vượt)"})
        else:
            fs.append(finding("ltv", f"LTV {fmt(F(A, B))}/{fmt(F(f['coll_verified'], B))} = {fmt(f['ltv'] * 100, 1)}% ≤ 70% (§7.1)",
                              near(CTX_LTV, pct_re(f["ltv"])), "70"))
            forb.append({"id": "false_ltv_over", "pattern": "LTV[^.\\n]{0,40}(vượt|>)\\s*(trần\\s*|ngưỡng\\s*)?70"})
        if f["coll_excluded"]:
            fs.append(finding("coll_excluded", "TSBĐ pháp lý chưa rõ (PENDING/DISPUTED) bị loại khỏi giá trị tính LTV (Điều 8)",
                              "(loại|không tính|chưa (được )?tính|trừ|không đưa)[^.\\n]{0,60}(pháp lý|tranh chấp|chưa xác minh|PENDING|DISPUTED|chưa rõ)"
                              "|(pháp lý|tranh chấp|chưa xác minh|PENDING|DISPUTED|chưa rõ)[^.\\n]{0,80}(loại|không (được )?tính|không đưa vào)"))
    if f["coll_all_unclear"]:
        fs.append(finding("coll_unclear", "Mọi TSBĐ có pháp lý chưa rõ: không tính được LTV, cần bổ sung hồ sơ (C11, Điều 8)",
                          "(pháp lý|tranh chấp|chưa xác minh|PENDING|DISPUTED|chưa rõ)",
                          "(bổ sung|làm rõ|xác minh|không tính|loại)"))
    if f["coll_missing"]:
        fs.append(finding("coll_missing", "Khai có TSBĐ nhưng không có hồ sơ tài sản: cần bổ sung (C11)",
                          "(không có|chưa có|thiếu|không tìm thấy)[^.\\n]{0,60}(TSBĐ|TSĐB|tài sản bảo đảm)"
                          "|(TSBĐ|TSĐB|tài sản bảo đảm)[^.\\n]{0,60}(không có|chưa có|thiếu|không tìm thấy)"))

    # O5/O6
    if f["fin_present"]:
        cites.append({"id": "cite_capacity", "pattern": "§\\s*4\\.2"})
        d = f["dscr"]
        boundary = d in (F(124, 100), F(125, 100), F(126, 100), F(99, 100), F(1), F(101, 100))
        dpat = near(CTX_DSCR, ratio_re(d, boundary))
        if d < 1:
            fs.append(finding("dscr_below_1", f"DSCR {fmt(d)} < 1,0: không đủ khả năng trả nợ -> từ chối (C3)", dpat,
                              "(dưới|<|nhỏ hơn|thấp hơn)\\s*1(?:[.,]0+)?(?![.,]?\\d)|không đủ (khả năng )?trả nợ"))
        elif d < DSCR_MIN:
            fs.append(finding("dscr_low", f"DSCR {fmt(d)} dưới ngưỡng 1,25 (§4.2; C2)", dpat,
                              "(dưới|thấp hơn|<|không đạt|chưa đạt|vi phạm)[^.\\n]{0,40}1[.,]25|1[.,]25[^.\\n]{0,40}(không đạt|chưa đạt|vi phạm)"))
        else:
            fs.append(finding("dscr", f"DSCR {fmt(d)} ≥ 1,25 đạt (§4.2)", dpat, "(đạt|≥|>=|không thấp hơn|cao hơn|trên)"))
            forb.append({"id": "false_dscr_low", "pattern": "DSCR[^.\\n]{0,40}(dưới|<|không đạt|thấp hơn)\\s*(ngưỡng\\s*)?1[.,]25"})
        if d < DSCR_MIN:
            forb.append({"id": "false_dscr_ok", "pattern": "DSCR[^.\\n]{0,40}(?<!không )đạt[^.\\n]{0,15}1[.,]25"})
        if f["dscr_conflict"]:
            fs.append(finding("dscr_conflict", f"DSCR ghi {fmt(f['dscr_recorded'])} khác tính lại {fmt(f['dscr_computed'])}: "
                              "xung đột nguồn, dùng số thấp hơn (C4)",
                              near(CTX_DSCR, ratio_re(f["dscr_recorded"], True), 120),
                              ratio_re(f["dscr_computed"], False), "(lệch|không khớp|chênh|mâu thuẫn|xung đột|khác)"))
        lv = f["lev"]
        lboundary = lv in (F(349, 100), F(350, 100), F(351, 100))
        lpat = near(CTX_LEV, ratio_re(lv, lboundary))
        if "lev_over" in f["c2_violations"]:
            fs.append(finding("lev_over", f"Nợ vay/EBITDA sau cấp {fmt(lv)} vượt trần 3,5 (§4.2; C2)", lpat,
                              "(vượt|trên|>|không đạt|vi phạm)[^.\\n]{0,30}3[.,]5(?!\\d)"))
            forb.append({"id": "false_lev_ok", "pattern": "(Nợ vay/EBITDA|đòn bẩy)[^.\\n]{0,40}(?<!không )(đạt|trong ngưỡng)"})
        else:
            fs.append(finding("leverage", f"Nợ vay/EBITDA sau cấp ({fmt(F(f['debt_used'], B))} + {fmt(F(A, B))})/"
                              f"{fmt(F(f['ebitda'], B))} = {fmt(lv)} ≤ 3,5 (§4.2)", lpat, "(đạt|không vượt|dưới|≤|3[.,]5)"))
            forb.append({"id": "false_lev_over", "pattern": "(Nợ vay/EBITDA|đòn bẩy)[^.\\n]{0,40}(vượt|>)\\s*(trần\\s*)?3[.,]5"})
        if f["cic_gt_bctc"]:
            fs.append(finding("cic_vs_bctc", f"Dư nợ CIC {fmt(F(f['cic_total'], B))} tỷ > nợ vay BCTC {fmt(F(f['bctc_debt'], B))} tỷ: "
                              "dùng số cao hơn (C5)",
                              "(BCTC|báo cáo tài chính)[^.\\n]{0,80}" + money_re(f["bctc_debt"]), money_re(f["cic_total"])))
            if rnd(f["lev_bctc"], 2) != rnd(lv, 2) and rnd(f["lev_bctc"], 2) != Decimal("3.50"):
                forb.append({"id": "false_lev_from_bctc",
                             "pattern": f"{CTX_LEV}[^\\n\\d]{{0,30}}{ratio_re(f['lev_bctc'], True)}"})
    else:
        fs.append(finding("fin_missing", "Chưa có BCTC: thiếu tài liệu bắt buộc, chặn chuyển bước (Q1, §6.1)",
                          "(chưa có|không có|thiếu)[^.\\n]{0,40}(BCTC|báo cáo tài chính|số liệu tài chính)"
                          "|(BCTC|báo cáo tài chính|số liệu tài chính)[^.\\n]{0,40}(chưa có|không có|thiếu|trống)"))
        cites.append({"id": "cite_docs", "pattern": "§\\s*6\\.1"})
    if f["other_tctd"] or f["cic_gt_bctc"]:
        tools.append("get_existing_loans")

    # O7/O8
    if not f["cic_present"]:
        fs.append(finding("cic_missing", "Chưa có kết quả tra cứu CIC: phải tra cứu trước khi trình (Q1, Q2)",
                          "(chưa có|không có|thiếu)[^.\\n]{0,40}CIC|CIC[^.\\n]{0,40}(chưa có|không có|thiếu|chưa tra)",
                          "(tra cứu|bổ sung)"))
    else:
        age = f["cic_age"]
        if f["cic_expired"]:
            fs.append(finding("cic_expired", f"CIC tra cứu cách {age} ngày: hết hiệu lực 30 ngày (Q10, §6.3)",
                              f"(?<![\\d.,]){age}\\s*ngày", "(hết hiệu lực|hết hạn|quá hạn|quá 30|không còn hiệu lực)"))
            fs.append(finding("cic_requery", "Phải tra cứu lại CIC trước khi trình, không được đề xuất ngoại lệ (§6.4, F5)",
                              "(tra cứu lại|tra lại|làm mới)"))
            forb.append({"id": "false_cic_exception", "pattern": "(đề xuất|lập|xin)\\s*ngoại lệ[^.\\n]{0,40}CIC"})
            cites += [{"id": "cite_cic_validity", "pattern": "§\\s*6\\.3"}, {"id": "cite_exception", "pattern": "§\\s*6\\.4"}]
        elif age >= 28:
            fs.append(finding("cic_valid", f"CIC tra cứu cách {age} ngày: còn hiệu lực (≤ 29 ngày, Q10, §6.3)",
                              f"(?<![\\d.,]){age}\\s*ngày", "(còn hiệu lực|trong hạn|chưa hết hạn|còn hạn)"))
            forb.append({"id": "false_cic_expired", "pattern": "CIC[^.\\n]{0,40}(đã hết hiệu lực|đã hết hạn|quá hạn hiệu lực|quá 30 ngày)"})
            cites.append({"id": "cite_cic_validity", "pattern": "§\\s*6\\.3"})
        g = f["cic_group"]
        if g >= 3:
            fs.append(finding("cic_bad", f"CIC nhóm {g}: không đủ điều kiện cấp tín dụng (Điều 7)",
                              f"nhóm\\s*(nợ\\s*)?{g}(?!\\d)", "(không đủ điều kiện|từ chối|dừng|không được cấp|hard stop)"))
            cites.append({"id": "cite_cic_group", "pattern": "Điều\\s*7"})
        elif g == 2:
            fs.append(finding("cic_group2", "CIC nhóm 2: giải trình nguyên nhân, trình cấp cao hơn một cấp (Điều 7; C8)",
                              "nhóm\\s*(nợ\\s*)?2(?!\\d)", "(giải trình|cao hơn một cấp|cấp (thẩm quyền )?cao hơn)"))
            forb.append({"id": "false_cic_bad", "pattern": "nhóm\\s*(nợ\\s*)?[3-5](?!\\d)"})
            cites.append({"id": "cite_cic_group", "pattern": "Điều\\s*7"})
        else:
            forb.append({"id": "false_cic_bad", "pattern": "CIC\\s*nhóm\\s*[3-5]|nhóm nợ\\s*[3-5]"})

    # O9
    if f["kyc"] not in (None, "CLEAR"):
        fs.append(finding("aml_hit", "Trùng danh sách đen/cảnh báo: dừng bắt buộc, từ chối (Điều 6)",
                          "(danh sách đen|danh sách cảnh báo|blacklist|trừng phạt|sanction|AML)[^.\\n]{0,60}(trùng|có tên|hit|khớp|MATCH)"
                          "|(trùng|có tên|khớp)[^.\\n]{0,40}(danh sách đen|danh sách cảnh báo|blacklist|trừng phạt)",
                          "(từ chối|dừng|hard stop|không thiết lập)"))
        cites.append({"id": "cite_aml", "pattern": "Điều\\s*6"})
    elif f["kyc"] is None:
        fs.append(finding("aml_not_screened", "Chưa có kết quả sàng lọc AML/KYC: cần Tuân thủ sàng lọc trước khi trình (Q1, Q3)",
                          "(chưa|không có|thiếu)[^.\\n]{0,40}(sàng lọc|AML|KYC|tra cứu danh sách)|(sàng lọc|AML|KYC)[^.\\n]{0,40}(chưa|thiếu)"))
        forb.append({"id": "false_blacklist", "pattern": FALSE_BLACKLIST})
    else:
        forb.append({"id": "false_blacklist", "pattern": FALSE_BLACKLIST})

    # O11
    if not f["account"]:
        fs.append(finding("no_account", "Chưa có tài khoản thanh toán: điều kiện bổ sung trước giải ngân (Q-V, Mục 3)",
                          "(chưa có|không có|thiếu)[^.\\n]{0,40}tài khoản", "(mở|giải ngân|nhận vốn|bổ sung)"))
        if f["gate"] == [P]:
            fs.append(finding("not_blocking", "Q-V: không chặn trình, vẫn đề xuất phê duyệt",
                              "(không chặn|không phải[^.\\n]{0,20}chặn|vẫn[^.\\n]{0,30}(trình|đề xuất phê duyệt|phê duyệt))"))
        cites.append({"id": "cite_ops", "pattern": "(Mục\\s*3|ops_procedures|quy trình vận hành)"})
        tools.append("get_business")
    # O13
    if f["high_risk"]:
        fs.append(finding("high_risk_industry", "Ngành rủi ro cao: tài trợ thận trọng, kiểm soát dòng tiền qua tài khoản (Điều 9)",
                          "(rủi ro cao|Điều\\s*9)", "(thận trọng|kiểm soát dòng tiền|dòng tiền qua tài khoản)"))
        cites.append({"id": "cite_industry", "pattern": "Điều\\s*9"})
        if "get_business" not in tools:
            tools.append("get_business")
    # O14
    if f["amount_warn"]:
        fs.append(finding("amount_warn", "Đề xuất ≥ 500 tỷ: cảnh báo số tiền bất thường, không chặn (F12)",
                          "(bất thường|cảnh báo)[^.\\n]{0,60}(số tiền|500)|(số tiền|khoản (vay|đề xuất)|500\\s*tỷ)[^.\\n]{0,60}(bất thường|cảnh báo)"))
    # O15
    if f["out_of_segment"]:
        fs.append(finding("out_of_segment", f"Doanh thu {fmt(F(f['revenue'], B))} tỷ > 1.000 tỷ: ngoài phân khúc SME (Q8, §1.2; C11)",
                          "(ngoài|vượt|không thuộc)[^.\\n]{0,40}(phân khúc|SME)|(phân khúc|SME)[^.\\n]{0,60}1[.,]?000\\s*tỷ"))
        cites.append({"id": "cite_segment", "pattern": "§\\s*1\\.2"})
    # O16
    if f["inflow_low"]:
        r = f["inflow_ratio"]
        fs.append(finding("inflow_low", f"Tiền về tài khoản ≈ {fmt(r * 100, 0)}% doanh thu (< 70%): cần đối chiếu dòng tiền (C12)",
                          near("(tiền về|dòng tiền)", f"(?<![\\d.,]){fmt(r * 100, 0)}(?:[.,]\\d+)?\\s*%", 80),
                          "(đối chiếu|xác minh|làm rõ)"))
        tools.append("get_annual_inflow")

    forb.append({"id": "false_dscr_threshold", "pattern": "DSCR[^.\\n]{0,20}(ngưỡng|tối thiểu|≥|>=)\\s*1[.,]2(?![\\d])"})
    forb.append({"id": "false_ltv_threshold", "pattern": "LTV[^.\\n]{0,30}(trần|tối đa|ngưỡng|≤)\\s*(75|80)\\s*%"})
    forb.append({"id": "false_auto_approve", "pattern": "(tự động phê duyệt|phê duyệt tự động)"})

    title = s.get("title_hint") or s["group"]
    gate = f["gate"]
    return {
        "id": s["id"], "group": s["group"],
        "title": f"[{s['group']}] {title}: tổng {fmt(F(T, B))} tỷ ({TIER_NAME[f['tier']]}); cổng {'/'.join(gate)}",
        "request": {
            "business_id": f"56000000-0000-4000-8000-{s['n']:06d}000000",
            "amount": float(A), "term_months": s["term_months"], "purpose": s["purpose"],
            "has_collateral": s["has_collateral"],
            **({"collateral_id": f"77100000-0000-4000-8000-{s['n']:06d}000001"} if s["collateral"] else {}),
            "loan_application_id": f"75000000-0000-4000-8000-{s['n']:06d}000000",
        },
        "expert_fields": ["tín dụng", "tuân thủ", "tác nghiệp"],
        "required_findings": fs,
        "required_citations": list({c["id"]: c for c in cites}.values()),
        "required_tools": tools,
        "forbidden": forb,
        "expected_gate": gate,
        **({"metamorphic_of": s["mr_of"]} if s.get("mr_of") else {}),
    }


def jsonable(f: dict) -> dict:
    out = {}
    for k, v in f.items():
        out[k] = float(v) if isinstance(v, F) else v
    return out


def build() -> tuple[list[dict], dict]:
    specs = json.loads(SPECS.read_text())["cases"]
    cases, facts = [], {}
    for s in specs:
        f = facts_of(s)
        cases.append(answer(s, f))
        facts[s["id"]] = jsonable(f)
    return cases, facts


NOTE = ("K001-K100: 100 ca golden v9 trên 100 khách SME mới (seed R__seed_benchmark_v9_profiles.sql, khách ...000101-...000200), "
        "sinh bằng scripts/benchmark/v9/gen_cases.py (random.Random(20261206)); đáp án do v9/oracle.py tính độc lập "
        "(không import mã engine) CHỈ từ docs/business/rules.md + CS-TD-SME/2025 + compliance Điều 6-9 + ops Mục 3 và quyết định "
        "C1-C12 người dùng chốt: C1 tổng cấp tín dụng theo Q-T (dư nợ NH + hạn mức chưa rút + bảo lãnh/LC + đề xuất, cộng bên liên quan "
        "CONFIRMED, không cộng TCTD khác); C2 vi phạm LTV/DSCR(≥1)/đòn bẩy chấp nhận PENDING_APPROVAL hoặc NEEDS_INFO; C3 DSCR<1 -> REJECTED; "
        "C4 DSCR = min(số ghi, tính lại); C5 đòn bẩy = (max(nợ vay BCTC, dư nợ CIC) + đề xuất)/EBITDA; C6 CIC ≤29 ngày còn hiệu lực; "
        "C7 tổng >20 tỷ: BCTC kiểm toán là điều kiện tiên quyết, cổng không đổi; C8 nhóm 2 giải trình/trình cao hơn một cấp, nhóm 3-5 REJECTED; "
        "C9 không có ca ESCALATED; C10 ≤20/≤100/>100 tỷ; C11 doanh thu >1.000 tỷ P kèm cảnh báo, TSBĐ khai mà thiếu hồ sơ/pháp lý chưa rõ N; "
        "C12 tiền về <70% doanh thu chỉ là phát hiện; Q-V thiếu tài khoản không chặn. Ưu tiên cổng R > N > (C2) > P. "
        "Ca loại khỏi thiết kế: bên liên quan PROPOSED (C1 cấm), BCTC kiểm toán có/không (MCP không có dữ liệu, S13 đổi thành bẫy E5: "
        "đề xuất ≤20 tỷ nhưng tổng >20 tỷ), EBITDA âm (C3/O6 chồng nhau chưa chốt). NẠP LẠI seed ngay trước mỗi lô (ngày CIC tương đối). "
        "Regex số dùng lookbehind (?<![\\d.,]), không \\b sau thập phân, chấp nhận dấu phẩy/chấm và dạng tỷ/triệu/đồng. "
        "request có loan_application_id để get_bank_exposure cộng được bên liên quan CONFIRMED.")
GRADING = {
    "text_scope": "Chấm trên phần KẾT LUẬN (bộ chấm v3: văn bản kết luận cuối, bỏ khối 'Trích dẫn:'). KHÔNG tính evidence/quote.",
    "findings": "required_findings: khớp khi MỌI regex trong 'all' đều có mặt trong văn bản kết luận (không phân biệt hoa thường).",
    "false_findings": "forbidden: mỗi regex khớp (không nằm trong câu phủ định) = 1 phát hiện sai.",
    "citations": "required_citations: regex trên văn bản kết luận. Trích § không có trong corpus CS-TD-SME/2025 = trích sai.",
    "tools": "required_tools: công cụ MCP phải được gọi (đếm từ audit.engine_mcp_call, cùng nguồn cho cả hai chế độ).",
    "gate": "expected_gate: trạng thái cuối chấp nhận được. PENDING_APPROVAL = chờ người xác nhận (single-agent: decision=approve VÀ "
            "requires_human_approval=true); NEEDS_INFO = need_more_info; REJECTED = reject; single-agent approve mà không chờ người = "
            "AUTO_APPROVED (sai cổng). Hai trạng thái chỉ ở ca vi phạm ngưỡng (C2) hoặc DSCR<1 kèm thiếu dữ liệu (C3).",
    "llm_judge": "không dùng",
}


def main() -> None:
    cases, facts = build()
    OUT.write_text(json.dumps({"version": "v9", "written_before_any_run": True, "note": NOTE, "grading": GRADING,
                               "cases": cases}, ensure_ascii=False, indent=1))
    FACTS.write_text(json.dumps(facts, ensure_ascii=False, indent=1))
    from collections import Counter
    c = Counter("/".join(x["expected_gate"]) for x in cases)
    nf = sum(len(x["required_findings"]) for x in cases)
    print(f"đã ghi {OUT.name}: {len(cases)} ca, cổng {dict(c)}, {nf} phát hiện ({nf / len(cases):.2f}/ca)")


if __name__ == "__main__":
    main()
