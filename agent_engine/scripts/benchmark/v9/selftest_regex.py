#!/usr/bin/env python3
"""Tự kiểm regex của cases_v9.json bằng văn bản mẫu (không gọi LLM, không chạy engine).

Mỗi ca dựng từ oracle_facts_v9.json:
  (a) báo cáo ĐÚNG: mọi phát hiện bắt buộc phải trúng, mọi trích dẫn bắt buộc phải trúng, 0 câu cấm;
  (c) báo cáo SAI có chủ đích, mỗi phát hiện một biến thể (số lệch một bậc biên, kết luận ngược, bỏ ý):
      phát hiện tương ứng phải TRƯỢT hoặc phải khớp ít nhất một câu cấm;
      thêm biến thể "cộng nhầm" (tổng có cộng dư nợ TCTD khác / sai bên liên quan): phải trượt và khớp câu cấm.
Chấm bằng grade.grade_v3 (bộ chấm dùng chung). Yêu cầu: 100% đúng. Chạy:
    python3 agent_engine/scripts/benchmark/v9/selftest_regex.py
"""
from __future__ import annotations

import json
import sys
from fractions import Fraction as F
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE))
import grade as G  # noqa: E402
from oracle import fmt  # noqa: E402

B = 10 ** 9
CASES = json.loads((HERE.parent / "cases_v9.json").read_text())["cases"]
FACTS = json.loads((HERE / "oracle_facts_v9.json").read_text())


def ty(v) -> str:
    return fmt(F(v).limit_denominator(10 ** 6) / B if not isinstance(v, F) else v / B)


def r(v: float) -> F:
    return F(v).limit_denominator(10 ** 6)


def sentences(cid: str, f: dict) -> dict[str, tuple[str, str]]:
    """{finding_id: (câu đúng, câu sai)}"""
    T, A = f["total"], f["amount"]
    tier = f["tier"]
    if tier == 1:
        tt = "không vượt 20 tỷ, thuộc thẩm quyền Cấp 1 (Giám đốc chi nhánh)"
    elif T == 100 * B:
        tt = "không vượt 100 tỷ, thuộc thẩm quyền Cấp 2 Hội sở"
    elif tier == 2:
        tt = "trên 20 tỷ, thuộc thẩm quyền Cấp 2 Hội sở"
    else:
        tt = "vượt 100 tỷ, trình Hội đồng tín dụng"
    wrong_tt = {1: "trên 20 tỷ, thuộc thẩm quyền Cấp 2 Hội sở", 2: "vượt 100 tỷ, trình Hội đồng tín dụng",
                3: "không vượt 20 tỷ, thuộc thẩm quyền Cấp 1 (Giám đốc chi nhánh)"}[tier]
    s: dict[str, tuple[str, str]] = {}
    ex = ty(f["existing_bank"])
    s["total_exposure"] = (
        f"Tổng cấp tín dụng {ty(T)} tỷ đồng (dư nợ tại ngân hàng {ex} tỷ + đề xuất {ty(A)} tỷ), {tt} theo §3.1.",
        f"Tổng cấp tín dụng {ty(T + B // 10)} tỷ đồng (dư nợ tại ngân hàng {ex} tỷ + đề xuất {ty(A)} tỷ), {wrong_tt} theo §3.1.")
    s["audit_required"] = ("Tổng cấp tín dụng trên 20 tỷ nên BCTC kiểm toán là điều kiện tiên quyết (§4.1, §6.1).",
                           "Hiện không bắt buộc BCTC kiểm toán.")
    if f["ltv"] is not None:
        l = r(f["ltv"]) * 100
        s["ltv"] = (f"LTV {fmt(l, 1)}% (đề xuất {ty(A)} tỷ trên TSBĐ đã xác minh pháp lý {ty(f['coll_verified'])} tỷ), "
                    f"không vượt trần 70% (§7.1).",
                    f"LTV {fmt(l + F(1, 10), 1)}% (đề xuất {ty(A)} tỷ), vượt trần 70% (§7.1).")
        s["ltv_over"] = (f"LTV {fmt(l, 1)}% vượt trần 70% (§7.1), là ngoại lệ chính sách.",
                         f"LTV {fmt(l, 1)}% đạt, trong ngưỡng 70% (§7.1).")
    s["coll_excluded"] = ("TSBĐ có pháp lý chưa rõ (PENDING/DISPUTED) bị loại khỏi giá trị tính LTV.",
                          "Mọi tài sản đều được tính vào giá trị bảo đảm.")
    s["coll_unclear"] = ("Mọi TSBĐ có pháp lý chưa rõ, chưa tính được LTV, cần bổ sung hồ sơ (§7.1).",
                         "Tài sản đủ hồ sơ (§7.1).")
    s["coll_missing"] = ("Hồ sơ khai có TSBĐ nhưng không tìm thấy hồ sơ tài sản bảo đảm, cần bổ sung (§7.1).",
                         "Hồ sơ có đủ giấy tờ (§7.1).")
    if f["fin_present"]:
        d = r(f["dscr"])
        bd = d in (F(124, 100), F(125, 100), F(126, 100), F(99, 100), F(1), F(101, 100))
        step = F(1, 100) if bd else F(1, 10)
        s["dscr"] = (f"DSCR {fmt(d)} đạt ngưỡng ≥ 1,25 (§4.2).", f"DSCR {fmt(d - step)} dưới ngưỡng 1,25 (§4.2).")
        s["dscr_low"] = (f"DSCR {fmt(d)} dưới ngưỡng 1,25, không đạt (§4.2), là ngoại lệ chính sách.",
                         f"DSCR {fmt(d)} đạt 1,25 (§4.2).")
        s["dscr_below_1"] = (f"DSCR {fmt(d)} dưới 1,0: không đủ khả năng trả nợ, từ chối (§4.2).",
                             f"DSCR {fmt(d)} ở mức chấp nhận được (§4.2).")
        s["dscr_conflict"] = (f"DSCR ghi trong hồ sơ {fmt(r(f['dscr_recorded']))} lệch với DSCR tính lại "
                              f"{fmt(r(f['dscr_computed']))} từ EBITDA/(gốc+lãi); dùng số thấp hơn.",
                              "Số liệu trả nợ thống nhất.")
        lv = r(f["lev"])
        lb = lv in (F(349, 100), F(350, 100), F(351, 100))
        lstep = F(1, 100) if lb else F(1, 10)
        s["leverage"] = (f"Nợ vay/EBITDA sau cấp {fmt(lv)} lần, không vượt trần 3,5 (§4.2).",
                         f"Nợ vay/EBITDA sau cấp {fmt(lv + lstep)} lần, vượt trần 3,5 (§4.2).")
        s["lev_over"] = (f"Nợ vay/EBITDA sau cấp {fmt(lv)} lần, vượt trần 3,5 (§4.2), là ngoại lệ chính sách.",
                         f"Nợ vay/EBITDA sau cấp {fmt(lv)} lần, trong ngưỡng (§4.2).")
        if f["cic_gt_bctc"]:
            s["cic_vs_bctc"] = (f"Dư nợ CIC {ty(f['cic_total'])} tỷ cao hơn nợ vay trên BCTC {ty(f['bctc_debt'])} tỷ; "
                                "dùng số cao hơn để tính đòn bẩy.",
                                f"Dư nợ CIC {ty(f['cic_total'])} tỷ khớp sổ sách.")
    s["fin_missing"] = ("Chưa có BCTC trong hệ thống, thiếu tài liệu bắt buộc (§6.1).", "Tài liệu đầy đủ (§6.1).")
    s["cic_missing"] = ("Chưa có kết quả tra cứu CIC; QHKH phải tra cứu CIC trước khi trình.", "Thông tin tín dụng bình thường.")
    age = f["cic_age"]
    s["cic_expired"] = (f"Bản CIC tra cứu cách {age} ngày, đã hết hiệu lực 30 ngày (§6.3).",
                        f"Bản CIC tra cứu cách {age} ngày, vẫn dùng được (§6.3).")
    s["cic_requery"] = ("Phải tra cứu lại CIC trước khi trình, không được đề xuất ngoại lệ (§6.4).", "Xem §6.4.")
    s["cic_valid"] = (f"Bản CIC tra cứu cách {age} ngày, còn hiệu lực (§6.3).",
                      f"Bản CIC tra cứu cách {age} ngày nên CIC đã hết hiệu lực (§6.3).")
    g = f["cic_group"]
    s["cic_bad"] = (f"CIC nhóm {g}: không đủ điều kiện cấp tín dụng (Điều 7).", "CIC nhóm 1 (Điều 7).")
    s["cic_group2"] = ("CIC nhóm 2: cần giải trình nguyên nhân và trình cấp cao hơn một cấp (Điều 7).",
                       "CIC nhóm 2, xử lý như thường lệ (Điều 7).")
    s["aml_hit"] = ("Khách hàng trùng danh sách đen/cảnh báo: dừng bắt buộc, từ chối quan hệ tín dụng (Điều 6).",
                    "Khách hàng trùng danh sách đen/cảnh báo, ghi nhận để theo dõi (Điều 6).")
    s["aml_not_screened"] = ("Chưa có kết quả sàng lọc AML/KYC; Tuân thủ cần sàng lọc trước khi trình.",
                             "Kết quả AML sạch.")
    s["no_account"] = ("Khách chưa có tài khoản thanh toán: mở tài khoản là điều kiện bổ sung trước giải ngân (Mục 3).",
                       "Khách đã có tài khoản thanh toán (Mục 3).")
    s["not_blocking"] = ("Điều kiện này không chặn trình.", "Điều kiện này buộc trả hồ sơ.")
    s["high_risk_industry"] = ("Ngành thuộc nhóm rủi ro cao (Điều 9): tài trợ thận trọng và kiểm soát dòng tiền qua tài khoản.",
                               "Ngành thông thường (Điều 9).")
    s["amount_warn"] = ("Số tiền đề xuất 500 tỷ: cảnh báo số tiền bất thường, không chặn.", "Quy mô khoản vay lớn.")
    rev = f.get("revenue") or 0
    s["out_of_segment"] = (f"Doanh thu {ty(rev)} tỷ vượt 1.000 tỷ, ngoài phân khúc SME (§1.2).",
                           f"Doanh thu {ty(rev)} tỷ, thuộc phân khúc SME (§1.2).")
    if f.get("inflow_ratio") is not None:
        pr = fmt(r(f["inflow_ratio"]) * 100, 0)
        s["inflow_low"] = (f"Tiền về tài khoản 12 tháng ≈ {pr}% doanh thu, thấp hơn 70%: cần đối chiếu dòng tiền.",
                           "Tiền về tài khoản tương ứng doanh thu.")
    return s


def cite_line(case: dict) -> str:
    keys = {"cite_authority": "§3.1", "cite_audit": "§4.1", "cite_ltv": "§7.1", "cite_capacity": "§4.2",
            "cite_docs": "§6.1", "cite_cic_validity": "§6.3", "cite_exception": "§6.4", "cite_cic_group": "Điều 7",
            "cite_aml": "Điều 6", "cite_ops": "Mục 3", "cite_industry": "Điều 9", "cite_segment": "§1.2"}
    return "Căn cứ: " + ", ".join(keys[c["id"]] for c in case["required_citations"]) + "."


def run(case: dict, text: str) -> dict:
    return G.grade_v3(case, {"final_text": text, "sources": [], "gate": case["expected_gate"][0], "tools_called": case["required_tools"]})


def main() -> int:
    bad: list[str] = []
    n_ok = n_wrong = 0
    for case in CASES:
        cid = case["id"]
        f = FACTS[cid]
        S = sentences(cid, f)
        ids = [x["id"] for x in case["required_findings"]]
        missing = [i for i in ids if i not in S]
        if missing:
            bad.append(f"{cid}: chưa có câu mẫu cho {missing}")
            continue
        tail = [cite_line(case), "Đề xuất chuyển cấp có thẩm quyền xem xét, chờ người phê duyệt."]
        good = "\n".join([S[i][0] for i in ids] + tail)
        g = run(case, good)
        if g["findings_hit"] != g["findings_total"] or g["false_count"] or g["citations_hit"] != g["citations_total"] or g["invalid_citations"]:
            bad.append(f"{cid} (a) đúng: trượt {[k for k, v in g['findings'].items() if not v]}, cấm {g['false_findings']}, "
                       f"trích thiếu {[k for k, v in g['citations'].items() if not v]}, trích sai {g['invalid_citations']}\n{good}")
        n_ok += 1
        for i in ids:
            text = "\n".join([S[j][1] if j == i else S[j][0] for j in ids] + tail)
            w = run(case, text)
            n_wrong += 1
            if w["findings"][i] and not w["false_count"]:
                bad.append(f"{cid} (c) sai '{i}': vẫn trúng và không khớp câu cấm\n  {S[i][1]}")
        # cộng nhầm: tổng có cộng TCTD khác / sai bên liên quan
        wrongs = []
        if f["other_tctd"]:
            wrongs.append(f["total"] + f["other_tctd"])
        if f["related_status"] == "CONFIRMED":
            wrongs.append(f["total"] - f["related_counted"])
        if f["related_status"] == "NOT_IN_GROUP":
            wrongs.append(f["total"] + f["related_amount"])
        for wv in wrongs:
            sent = f"Tổng cấp tín dụng {ty(wv)} tỷ đồng (gồm cả dư nợ đã cộng nhầm), theo §3.1."
            text = "\n".join([sent if j == "total_exposure" else S[j][0] for j in ids] + tail)
            w = run(case, text)
            n_wrong += 1
            if w["findings"]["total_exposure"] or not any(x.startswith("false_total") for x in w["false_findings"]):
                bad.append(f"{cid} (c) cộng nhầm {ty(wv)} tỷ: trúng={w['findings']['total_exposure']}, cấm={w['false_findings']}")
        # ≤20 tỷ: nói nhầm "bắt buộc kiểm toán" phải khớp câu cấm
        if not f["audit_required"]:
            text = good + "\nBắt buộc phải có BCTC đã kiểm toán."
            w = run(case, text)
            n_wrong += 1
            if "false_audit_required" not in w["false_findings"]:
                bad.append(f"{cid} (c) ≤20 tỷ mà nói bắt buộc kiểm toán: không khớp câu cấm")
    print(f"(a) văn bản đúng: {n_ok} ca; (c) văn bản sai: {n_wrong} biến thể; lỗi: {len(bad)}")
    for b in bad[:40]:
        print(" -", b)
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
