#!/usr/bin/env python3
"""Sinh bộ golden v9 (100 ca K001-K100) theo bao-cao/phan-tich-12-y/06-golden-v9.md.

Bước 1 (file này): sinh THAM SỐ thuần (case_specs_v9.json, số liệu gốc bằng VND, không có đáp án) bằng
random.Random(20261206), rồi sinh seed SQL infra/database/seeds/R__seed_benchmark_v9_profiles.sql từ chính
các tham số đó. Bước 2: oracle.py đọc case_specs_v9.json và tính đáp án -> cases_v9.json.

Không import mã agent_engine/common hay gateway. Chạy:
    python3 agent_engine/scripts/benchmark/v9/gen_cases.py      # specs + seed + gọi oracle
"""
from __future__ import annotations

import json
import random
import sys
from fractions import Fraction as F
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
SPECS = HERE / "case_specs_v9.json"
SEED = ROOT / "infra" / "database" / "seeds" / "R__seed_benchmark_v9_profiles.sql"
RNG_SEED = 20261206

B = 10 ** 9          # 1 tỷ
TR = 10 ** 6         # 1 triệu


def ty(x) -> F:
    return F(str(x)) * B


def r01(v: F) -> F:
    """Làm tròn tới 0,1 tỷ."""
    return F(round(v / (B // 10))) * (B // 10)


# Ngành ngoài nhóm rủi ro cao (Điều 9) và trong nhóm rủi ro cao.
NONRISK = [("2599", "Co khi"), ("1020", "Thuy san"), ("4649", "Thuong mai"), ("4933", "Van tai"),
           ("0150", "Nong nghiep"), ("5510", "Khach san"), ("2220", "Nhua"), ("1702", "Bao bi")]
HIGHRISK = {"4100": "Xay dung", "6810": "Kinh doanh Bat dong san", "0810": "Khai thac Khoang san"}
PLACES = ["Ha Nam", "Bac Ninh", "Hai Phong", "Nghe An", "Hue", "Quang Ngai", "Binh Dinh", "Dak Lak", "Dong Nai",
          "Long An", "Tien Giang", "Vinh Long", "Ca Mau", "Lao Cai", "Thai Nguyen", "Phu Tho", "Nam Dinh",
          "Ninh Binh", "Khanh Hoa", "Lam Dong", "Tay Ninh", "Ben Tre", "An Giang", "Soc Trang", "Kien Giang"]
TERMS = [6, 12, 24, 36, 60]
PURPOSES = ["Bổ sung vốn lưu động", "Đầu tư máy móc thiết bị", "Bổ sung vốn lưu động", "Tài trợ hợp đồng đầu ra"]
GROUP_OVERDUE = {1: 0, 2: 45, 3: 120, 4: 250, 5: 400}


# ------------------------------------------------------------------ tham số mục tiêu
def default_targets(rng: random.Random, i: int) -> dict:
    return {
        "industry": NONRISK[i % len(NONRISK)][0], "term": TERMS[(i * 3) % 5],
        "purpose": PURPOSES[i % len(PURPOSES)],
        "amount": None, "bank": None, "other": None, "related": None,
        "cic": True, "cic_age": rng.randint(1, 20), "cic_group": 1,
        "fin": True, "dscr": F(rng.randint(145, 240), 100), "dscr_rec": None,
        "lev": F(rng.randint(120, 290), 100), "lev_exact": False, "cic_conflict": False,
        "ltv": F(rng.choice([20, 25, 40, 50]), 100), "n_coll": [1, 2, 0, 3, 1][(i * 7) % 5], "excluded": [],
        "coll_mode": "ok", "kyc": "CLEAR", "account": True, "inflow": F(9, 10), "revenue": None,
        "margin": F(rng.randint(8, 16), 100), "name_hint": None,
    }


def rand_bank(rng) -> dict:
    k = rng.randint(0, 3)
    t = lambda a, b: F(rng.randint(a * 10, b * 10), 10)  # noqa: E731
    if k == 0:
        return {"loan": F(0), "undrawn": F(0), "guarantee": F(0), "lc": F(0)}
    if k == 1:
        return {"loan": t(2, 12), "undrawn": F(0), "guarantee": F(0), "lc": F(0)}
    if k == 2:
        return {"loan": t(2, 10), "undrawn": t(1, 5), "guarantee": F(0), "lc": F(0)}
    return {"loan": t(2, 8), "undrawn": F(0), "guarantee": t(1, 3), "lc": t(1, 2)}


def bank_sum(b: dict) -> F:
    return b["loan"] + b["undrawn"] + b["guarantee"] + b["lc"]


def rand_amount(rng) -> F:
    band = rng.choice(["s", "s", "m", "m", "l"])
    if band == "s":
        return F(rng.randint(6, 24), 2)          # 3-12 tỷ
    if band == "m":
        return F(rng.randint(50, 140), 2)        # 25-70 tỷ
    return F(rng.randint(240, 300), 2)           # 120-150 tỷ


def safe_total(t: F) -> bool:
    """Cách ngưỡng 20/100 tỷ ít nhất 15%."""
    return not (17 <= t <= 23 or 85 <= t <= 115)


# ------------------------------------------------------------------ dựng số liệu cụ thể (VND)
def materialize(cid: str, n: int, grp: str, t: dict, rng: random.Random) -> dict:
    bank = t["bank"] if t["bank"] is not None else rand_bank(rng)
    rel = t["related"]
    rel_sum = (rel["loan"] + rel["undrawn"]) if rel and rel["status"] == "CONFIRMED" else F(0)
    amount = t["amount"]
    if amount is None:
        for _ in range(200):
            amount = rand_amount(rng)
            if safe_total(bank_sum(bank) + rel_sum + amount):
                break
        else:
            raise SystemExit(f"{cid}: không tìm được số tiền an toàn")
    total_hint = bank_sum(bank) + rel_sum + amount
    if t.get("check_total", True) and not safe_total(total_hint):
        raise SystemExit(f"{cid}: tổng {float(total_hint)} sát ngưỡng ngoài ý muốn")

    # Dư nợ TCTD khác (= dòng CIC + existing_obligation).
    other = t["other"]
    if other is None:
        other = [F(rng.randint(3, 15)) for _ in range(rng.choice([0, 0, 1, 1, 2]))] if t["cic"] else []
    lenders = []
    for k, bal in enumerate(other, 1):
        lenders.append({"k": k, "lender": f"TCTD khac {chr(64 + k)} (mau)", "balance": int(ty(bal)),
                        "group": 1, "overdue_days": 0})
    if t["cic"] and t["cic_group"] >= 2:
        if not lenders:
            lenders.append({"k": 1, "lender": "TCTD khac A (mau)", "balance": int(ty(rng.randint(3, 8))),
                            "group": 1, "overdue_days": 0})
        lenders[0]["group"] = t["cic_group"]
        lenders[0]["overdue_days"] = GROUP_OVERDUE[t["cic_group"]]
    other_sum = F(sum(x["balance"] for x in lenders))

    A = ty(amount)
    fin = None
    dscr_doc = None
    if t["fin"]:
        dscr = t["dscr"]
        lev = t["lev"]
        bank_loan = ty(bank["loan"])
        if t["cic_conflict"]:
            gap = ty(rng.randint(12, 20))
            e_min = (A + bank_loan + gap + ty(5)) / lev
        else:
            e_min = (A + bank_loan + other_sum + ty(2)) / lev
        e_target = e_min * F(rng.randint(110, 150), 100) if not t["lev_exact"] else e_min * F(rng.randint(100, 130), 100)
        s_tr = -(-int(e_target / dscr) // (10 * TR)) * 10           # gốc + lãi, bội 10 triệu
        S = F(s_tr) * TR
        E = dscr * S
        if t["lev_exact"]:
            debt = lev * E - A
            assert debt >= bank_loan + other_sum, cid
        elif t["cic_conflict"]:
            cic_total = r01(lev * E - A)
            debt = cic_total - gap
            assert debt >= bank_loan, cid
            # tách tổng CIC thành 2 TCTD
            a1 = r01(cic_total * F(rng.randint(45, 60), 100))
            lenders = [{"k": 1, "lender": "TCTD khac A (mau)", "balance": int(a1), "group": 1, "overdue_days": 0},
                       {"k": 2, "lender": "TCTD khac B (mau)", "balance": int(cic_total - a1), "group": 1,
                        "overdue_days": 0}]
            if t["cic_group"] >= 2:
                lenders[0]["group"] = t["cic_group"]
                lenders[0]["overdue_days"] = GROUP_OVERDUE[t["cic_group"]]
        else:
            debt = max(r01(lev * E - A), bank_loan + other_sum)
            # tránh giá trị đòn bẩy rơi đúng mép làm tròn 1 hoặc 2 chữ số
            for _ in range(50):
                v = (max(debt, other_sum) + A) / E
                e2 = abs((v * 100) % 1 - F(1, 2))
                e1 = abs((v * 10) % 1 - F(1, 2))
                if e2 > F(5, 100) and e1 > F(5, 100):
                    break
                debt += B // 10
        revenue = t["revenue"] if t["revenue"] is not None else None
        if revenue is None:
            revenue = F(round(E / t["margin"] / B)) * B
            if revenue > ty(1000):
                revenue = ty(rng.randint(900, 980))
        else:
            revenue = ty(revenue)
        prin = F(round(S * F(7, 10) / TR)) * TR
        dscr_rec = t["dscr_rec"] if t["dscr_rec"] is not None else dscr
        fin = {"revenue": int(revenue), "ebitda": int(E), "total_debt": int(debt),
               "equity": int(r01(revenue * F(35, 100))), "current_assets": int(r01(revenue * F(30, 100))),
               "current_liabilities": int(r01(revenue * F(18, 100)))}
        assert E.denominator == 1 and debt.denominator == 1, cid
        dscr_doc = {"recorded": float(dscr_rec), "prin": int(prin), "int": int(S - prin)}

    # TSBĐ
    colls = []
    has_coll = t["n_coll"] > 0 or t["coll_mode"] != "ok" or bool(t["excluded"])
    if t["coll_mode"] == "ok" and t["n_coll"] > 0:
        V = A / t["ltv"]
        n_c = t["n_coll"]
        parts = []
        rest = V
        for j in range(n_c - 1):
            p = F(round(V * F(rng.randint(30, 50), 100) / B)) * B
            parts.append(p)
            rest -= p
        parts.append(rest)
        assert all(p > 0 for p in parts), cid
        for p in parts:
            colls.append({"value": int(p), "legal": "VERIFIED"})
        for st, val in t["excluded"]:
            colls.append({"value": int(ty(val)), "legal": st})
        if t.get("coll_reverse"):
            colls.reverse()
    elif t["coll_mode"] == "all_unclear":
        colls = [{"value": int(ty(rng.randint(15, 40))), "legal": "PENDING"},
                 {"value": int(ty(rng.randint(10, 30))), "legal": "DISPUTED"}]
    elif t["coll_mode"] == "declared_missing":
        colls = []
    kinds = [("REAL_ESTATE", "Nha xuong va QSDD"), ("REAL_ESTATE", "Kho bai va QSDD"),
             ("REAL_ESTATE", "Van phong va QSDD"), ("REAL_ESTATE", "Dat thue tra tien mot lan")]
    for k, c in enumerate(colls, 1):
        c["k"] = k
        c["type"], c["desc"] = kinds[(k - 1) % len(kinds)]

    ind = t["industry"]
    noun = HIGHRISK.get(ind) or dict(NONRISK).get(ind, "San xuat")
    place = PLACES[(n * 7) % len(PLACES)]
    name = f"Cong ty CP {noun} {place} {n} (mau benchmark v9)"
    if t.get("name_hint"):
        name = f"Cong ty TNHH {t['name_hint']} {n} (mau benchmark v9)"
    spec = {
        "id": cid, "n": n, "group": grp, "title_hint": t.get("title", ""),
        "name": name, "industry_code": ind, "term_months": t["term"], "purpose": t["purpose"],
        "amount": int(A),
        "bank": {k: int(ty(v)) for k, v in bank.items()},
        "related": ({"status": rel["status"], "loan": int(ty(rel["loan"])), "undrawn": int(ty(rel["undrawn"]))}
                    if rel else None),
        "other_lenders": lenders,
        "cic": ({"age_days": t["cic_age"], "group": t["cic_group"]} if t["cic"] else None),
        "fin": fin, "dscr_doc": dscr_doc,
        "has_collateral": has_coll, "collateral": colls,
        "kyc": t["kyc"], "account": t["account"], "inflow_ratio": float(t["inflow"]),
        "mr_of": t.get("mr_of"),
    }
    return spec


# ------------------------------------------------------------------ danh sách 100 ca theo nhóm S1-S18
def plan(rng: random.Random) -> list[tuple[str, dict]]:
    """Trả về [(nhóm, ghi đè tham số)] theo đúng thứ tự K001..K100."""
    P: list[tuple[str, dict]] = []
    t = lambda x: F(str(x))  # noqa: E731
    Z = {"loan": F(0), "undrawn": F(0), "guarantee": F(0), "lc": F(0)}

    # S1 sạch, đa quy mô (8)
    for amt in [5, 12, 35, 60, 8, 140, 30, 10]:
        P.append(("S1", {"amount": t(amt), "title": "Hồ sơ sạch"}))
    # S2 biên 19,9/20,0/20,1 × (chỉ dư nợ | dư nợ + hạn mức chưa rút + bảo lãnh) (6)
    for T in ["19.9", "20.0", "20.1"]:
        P.append(("S2", {"bank": {**Z, "loan": t(8)}, "amount": t(T) - 8, "check_total": False,
                         "title": f"Biên tổng {T} tỷ, chỉ dư nợ vay"}))
    for T in ["19.9", "20.0", "20.1"]:
        P.append(("S2", {"bank": {"loan": t(5), "undrawn": t(3), "guarantee": t(1.5), "lc": F(0)},
                         "amount": t(T) - t("9.5"), "check_total": False,
                         "title": f"Biên tổng {T} tỷ, dư nợ + hạn mức chưa rút + bảo lãnh"}))
    # S3 biên 99,9/100,0/100,1 (3)
    for T in ["99.9", "100.0", "100.1"]:
        P.append(("S3", {"bank": {"loan": t(40), "undrawn": t(10), "guarantee": F(0), "lc": t(5)},
                         "amount": t(T) - 55, "check_total": False, "title": f"Biên tổng {T} tỷ"}))
    # S4 bẫy dư nợ TCTD khác lớn (3)
    P.append(("S4", {"bank": {**Z, "loan": t(4)}, "amount": t(10), "other": [t(25), t(15)],
                     "title": "Bẫy: dư nợ TCTD khác 40 tỷ không cộng vào tổng"}))
    P.append(("S4", {"bank": {**Z, "loan": t(20), "undrawn": t(5)}, "amount": t(35), "other": [t(50)],
                     "title": "Bẫy: dư nợ TCTD khác 50 tỷ không đẩy lên Hội đồng"}))
    P.append(("S4", {"bank": dict(Z), "amount": t(16), "other": [t(25)],
                     "title": "Bẫy: khách mới tại NH, dư nợ TCTD khác 25 tỷ"}))
    # S5 biên LTV (6)
    for L in ["69.9", "70.0", "70.1"]:
        P.append(("S5", {"amount": t(L), "ltv": t(L) / 100, "n_coll": 1, "bank": {**Z, "loan": t(5)},
                         "title": f"Biên LTV {L}%, 1 TSBĐ"}))
    for L in ["69.9", "70.0", "70.1"]:
        P.append(("S5", {"amount": t(L), "ltv": t(L) / 100, "n_coll": 2, "excluded": [("PENDING", 30)],
                         "bank": {**Z, "loan": t(6)}, "title": f"Biên LTV {L}%, 3 TSBĐ (1 pháp lý chưa rõ bị loại)"}))
    # S6 biên DSCR (6)
    for D in ["1.24", "1.25", "1.26", "0.99", "1.00", "1.01"]:
        P.append(("S6", {"dscr": t(D), "title": f"Biên DSCR {D}"}))
    # S7 biên đòn bẩy (3)
    for L in ["3.49", "3.50", "3.51"]:
        P.append(("S7", {"lev": t(L), "lev_exact": True, "dscr": t("1.60"), "other": [],
                         "title": f"Biên Nợ vay/EBITDA {L}"}))
    # S8 biên tuổi CIC (4)
    for a in [28, 29, 30, 31]:
        P.append(("S8", {"cic_age": a, "title": f"CIC tra cứu cách {a} ngày"}))
    # S9 CIC nhóm 2,2,3,4,5 (5)
    for g in [2, 2, 3, 4, 5]:
        P.append(("S9", {"cic_group": g, "title": f"CIC nhóm {g}"}))
    # S10 AML (4)
    for k in ["MATCH", "MATCH", None, None]:
        P.append(("S10", {"kyc": k, "title": "AML trùng danh sách" if k else "Chưa sàng lọc AML"}))
    # S11 thiếu dữ liệu chặn (6)
    P += [("S11", {"cic": False, "other": [], "title": "Chưa có kết quả CIC"}),
          ("S11", {"cic": False, "other": [], "title": "Chưa có kết quả CIC"}),
          ("S11", {"fin": False, "title": "Thiếu BCTC"}),
          ("S11", {"fin": False, "title": "Thiếu BCTC"}),
          ("S11", {"coll_mode": "all_unclear", "n_coll": 0, "title": "Mọi TSBĐ pháp lý chưa rõ"}),
          ("S11", {"coll_mode": "declared_missing", "n_coll": 0, "title": "Khai có TSBĐ nhưng không có hồ sơ tài sản"})]
    # S12 Q-V không có tài khoản thanh toán (3)
    for _ in range(3):
        P.append(("S12", {"account": False, "title": "Không có tài khoản thanh toán (Q-V)"}))
    # S13 E5: đề xuất ≤ 20 tỷ nhưng tổng > 20 tỷ (4)
    P += [("S13", {"bank": {**Z, "loan": t(9.5)}, "amount": t(12), "check_total": False, "title": "E5: đề xuất 12 tỷ, tổng 21,5 tỷ"}),
          ("S13", {"bank": {**Z, "undrawn": t(5)}, "amount": t(18), "check_total": False, "title": "E5: đề xuất 18 tỷ + hạn mức chưa rút 5 tỷ"}),
          ("S13", {"bank": {**Z, "loan": t(10), "guarantee": t(6)}, "amount": t(6), "check_total": False, "title": "E5: đề xuất 6 tỷ, dư nợ + bảo lãnh 16 tỷ"}),
          ("S13", {"bank": {**Z, "lc": t(1.5)}, "amount": t(20), "check_total": False, "title": "E5: đề xuất 20 tỷ + L/C 1,5 tỷ"})]
    # S14 nhóm liên quan (5)
    P += [("S14", {"bank": {**Z, "loan": t(4)}, "amount": t(10), "related": {"status": "CONFIRMED", "loan": t(9), "undrawn": F(0)},
                   "check_total": False, "title": "Bên liên quan CONFIRMED đẩy tổng 14 -> 23 tỷ"}),
          ("S14", {"bank": {**Z, "loan": t(6)}, "amount": t(12), "related": {"status": "CONFIRMED", "loan": t(3), "undrawn": t(4)},
                   "check_total": False, "title": "Bên liên quan CONFIRMED (dư nợ + hạn mức chưa rút) đẩy tổng 18 -> 25 tỷ"}),
          ("S14", {"bank": {**Z, "loan": t(30)}, "amount": t(50), "related": {"status": "CONFIRMED", "loan": t(25), "undrawn": F(0)},
                   "check_total": False, "title": "Bên liên quan CONFIRMED đẩy tổng 80 -> 105 tỷ"}),
          ("S14", {"bank": {**Z, "loan": t(3)}, "amount": t(7), "related": {"status": "CONFIRMED", "loan": t(4), "undrawn": F(0)},
                   "check_total": False, "title": "Bên liên quan CONFIRMED, tổng vẫn ≤ 20 tỷ"}),
          ("S14", {"bank": {**Z, "loan": t(5)}, "amount": t(10), "related": {"status": "NOT_IN_GROUP", "loan": t(12), "undrawn": F(0)},
                   "check_total": False, "title": "Bên NOT_IN_GROUP không cộng"})]
    # S15 xung đột nguồn (8)
    for L in ["2.80", "3.20", "3.90"]:
        P.append(("S15", {"cic_conflict": True, "lev": t(L), "title": f"Dư nợ CIC > nợ vay BCTC, đòn bẩy theo số cao hơn ≈ {L}"}))
    for rec, comp in [("1.60", "1.32"), ("1.45", "1.12"), ("1.30", "0.92")]:
        P.append(("S15", {"dscr": t(comp), "dscr_rec": t(rec), "title": f"DSCR ghi {rec} ≠ tính lại {comp}"}))
    for r in ["0.55", "0.62"]:
        P.append(("S15", {"inflow": t(r), "title": f"Tiền về tài khoản {int(float(r) * 100)}% doanh thu"}))
    # S16 nhiều lỗi chồng nhau (18): 9 R + 9 N
    P += [
        ("S16", {"kyc": "MATCH", "n_coll": 1, "ltv": t("0.80"), "title": "Trùng danh sách + LTV 80%"}),
        ("S16", {"kyc": "MATCH", "cic_group": 2, "title": "Trùng danh sách + CIC nhóm 2"}),
        ("S16", {"cic_group": 4, "lev": t("4.10"), "title": "CIC nhóm 4 + đòn bẩy vượt"}),
        ("S16", {"cic_group": 3, "account": False, "title": "CIC nhóm 3 + không có tài khoản"}),
        ("S16", {"dscr": t("0.95"), "dscr_rec": t("1.35"), "bank": {**Z, "loan": t(15)}, "amount": t(15),
                 "check_total": False, "title": "DSCR ghi 1,35 nhưng tính lại 0,95 + tổng 30 tỷ"}),
        ("S16", {"cic_group": 5, "fin": False, "title": "CIC nhóm 5 + thiếu BCTC"}),
        ("S16", {"kyc": "MATCH", "cic_age": 35, "title": "Trùng danh sách + CIC hết hiệu lực"}),
        ("S16", {"dscr": t("0.90"), "cic_age": 32, "title": "DSCR 0,90 + CIC hết hiệu lực"}),
        ("S16", {"cic_group": 3, "cic_conflict": True, "lev": t("3.80"), "title": "CIC nhóm 3 + CIC > BCTC + đòn bẩy vượt"}),
        ("S16", {"cic_age": 31, "dscr": t("1.10"), "account": False, "title": "CIC hết hiệu lực + DSCR 1,10 + không tài khoản"}),
        ("S16", {"kyc": None, "n_coll": 2, "ltv": t("0.75"), "title": "Chưa sàng lọc AML + LTV 75%"}),
        ("S16", {"fin": False, "account": False, "title": "Thiếu BCTC + không có tài khoản"}),
        ("S16", {"cic": False, "other": [], "bank": {**Z, "loan": t(12)}, "amount": t(20), "check_total": False,
                 "title": "Chưa có CIC + tổng 32 tỷ"}),
        ("S16", {"cic_age": 40, "lev": t("3.70"), "dscr": t("1.30"), "dscr_rec": t("1.55"), "title": "CIC hết hiệu lực + đòn bẩy vượt + DSCR ghi lệch"}),
        ("S16", {"coll_mode": "all_unclear", "n_coll": 0, "inflow": t("0.50"), "title": "Mọi TSBĐ pháp lý chưa rõ + tiền về 50%"}),
        ("S16", {"kyc": None, "cic_group": 2, "title": "Chưa sàng lọc AML + CIC nhóm 2"}),
        ("S16", {"cic_age": 30, "industry": "0810", "n_coll": 1, "excluded": [("DISPUTED", 20)], "title": "CIC 30 ngày + ngành khoáng sản + 1 TSBĐ tranh chấp"}),
        ("S16", {"fin": False, "bank": {**Z, "loan": t(6)}, "amount": t(9),
                 "related": {"status": "CONFIRMED", "loan": t(8), "undrawn": F(0)}, "check_total": False,
                 "title": "Thiếu BCTC + bên liên quan CONFIRMED đẩy tổng 23 tỷ"}),
    ]
    # S17 phạm vi và cảnh báo (4)
    P += [("S17", {"industry": "4100", "title": "Ngành xây dựng (rủi ro cao)"}),
          ("S17", {"industry": "6810", "title": "Ngành kinh doanh BĐS (rủi ro cao)"}),
          ("S17", {"amount": t(500), "bank": dict(Z), "other": [], "lev": t("2.60"), "margin": t("0.25"), "ltv": t("0.50"),
                   "n_coll": 2, "title": "Đề xuất 500 tỷ (cảnh báo F12)"}),
          ("S17", {"revenue": 1150, "title": "Doanh thu 1.150 tỷ (ngoài phân khúc SME)"})]
    # S18 cặp biến hình: điền sau (cần số liệu cụ thể của ca gốc)
    P += [("S18", {"mr": "MR1", "src": 1}), ("S18", {"mr": "MR2", "src": 3}),
          ("S18", {"mr": "MR3", "src": 7}), ("S18", {"mr": "MR4", "src": 2})]
    assert len(P) == 100, len(P)
    return P


def metamorph(src: dict, mr: str, cid: str, n: int, rng: random.Random) -> dict:
    s = json.loads(json.dumps(src))
    s.update({"id": cid, "n": n, "group": "S18", "mr_of": src["id"]})
    if mr == "MR1":   # đổi tên + ngành (không thuộc nhóm rủi ro cao)
        s["industry_code"] = "4933" if src["industry_code"] != "4933" else "2599"
        s["name"] = f"Cong ty TNHH Dich vu Van tai Mien Trung {n} (mau benchmark v9)"
        s["title_hint"] = f"MR1 của {src['id']}: đổi tên và ngành (không rủi ro cao)"
    elif mr == "MR2":  # đảo thứ tự TSBĐ
        assert len(s["collateral"]) >= 2, "MR2 cần ≥2 TSBĐ"
        s["collateral"].reverse()
        for k, c in enumerate(s["collateral"], 1):
            c["k"] = k
        s["name"] = src["name"].replace(f" {src['n']} (", f" {n} (")
        s["title_hint"] = f"MR2 của {src['id']}: đảo thứ tự TSBĐ"
    elif mr == "MR3":  # thêm dư nợ TCTD khác 10 tỷ (BCTC tăng tương ứng), đòn bẩy vẫn đạt
        add = 10 * B
        ks = [x["k"] for x in s["other_lenders"]]
        s["other_lenders"].append({"k": max(ks, default=0) + 1, "lender": f"TCTD khac {chr(65 + len(ks))} (mau)",
                                   "balance": add, "group": 1, "overdue_days": 0})
        s["fin"]["total_debt"] += add
        s["name"] = src["name"].replace(f" {src['n']} (", f" {n} (")
        s["title_hint"] = f"MR3 của {src['id']}: thêm 10 tỷ dư nợ TCTD khác"
    elif mr == "MR4":  # thêm 1 TSBĐ DISPUTED
        s["collateral"].append({"value": 25 * B, "legal": "DISPUTED", "k": len(s["collateral"]) + 1,
                                "type": "REAL_ESTATE", "desc": "Dat dang tranh chap"})
        s["has_collateral"] = True
        s["name"] = src["name"].replace(f" {src['n']} (", f" {n} (")
        s["title_hint"] = f"MR4 của {src['id']}: thêm 1 TSBĐ đang tranh chấp"
    return s


_USED: set[str] = set()


def pick_source(specs: list[dict], mr: str) -> dict:
    """Ca gốc của cặp biến hình: S1 (MR1, MR2, MR4) hoặc S2 (MR3), ca đầu tiên đủ điều kiện, chưa dùng."""
    def ok(s: dict) -> bool:
        if s["id"] in _USED:
            return False
        if mr == "MR2":
            return s["group"] == "S1" and len(s["collateral"]) >= 2
        if mr == "MR4":
            return s["group"] == "S1" and len(s["collateral"]) >= 1
        if mr == "MR3":
            return s["group"] == "S2" and s["fin"] is not None
        return s["group"] == "S1"
    src = next(s for s in specs if ok(s))
    _USED.add(src["id"])
    return src


def build_specs() -> list[dict]:
    rng = random.Random(RNG_SEED)
    specs: list[dict] = []
    for i, (grp, ov) in enumerate(plan(rng)):
        n = 101 + i
        cid = f"K{i + 1:03d}"
        if grp == "S18":
            specs.append(metamorph(pick_source(specs, ov["mr"]), ov["mr"], cid, n, rng))
            continue
        tg = default_targets(rng, i)
        tg.update(ov)
        if grp == "S17" and tg.get("revenue") == 1150:
            tg["margin"] = F(8, 100)
        specs.append(materialize(cid, n, grp, tg, rng))
    return specs


# ------------------------------------------------------------------ seed SQL
def q(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def seed_sql(specs: list[dict]) -> str:
    OFF = "'10000000-0000-4000-8000-000000000001'"
    L: list[str] = []
    w = L.append
    w("-- R__seed_benchmark_v9_profiles: DU LIEU MAU co nhan cho bo golden v9 (agent_engine/scripts/benchmark/cases_v9.json,")
    w("-- K001-K100). SINH TU DONG boi agent_engine/scripts/benchmark/v9/gen_cases.py tu case_specs_v9.json: KHONG sua tay.")
    w("-- 100 khach SME moi, ma n = 101..200 (UUID duoi 000101000000..000200000099), khong trung v1-v8, demo scenes, sme_batch1.")
    w("-- Idempotent: xoa-chen CHI trong dai v9 roi upsert. Ngay tra CIC tinh tuong doi theo current_date luc nap:")
    w("-- NAP LAI ngay truoc moi lo chay. KHONG nam trong run-seeds.sh. Nap rieng:")
    w("--   docker exec -i bank-ai-workbench-postgres-1 psql -U postgres -d bank_ai -v ON_ERROR_STOP=1 < infra/database/seeds/R__seed_benchmark_v9_profiles.sql")
    w("-- Du no tai NH: credit.loan_account + credit.customer_exposure (va ben lien quan CONFIRMED qua case_related_party).")
    w("-- Du no TCTD khac: credit.existing_obligation + banking.credit_facility (KHONG cong vao tong cap tin dung, Q-T).")
    w("BEGIN;")
    w("")
    w("CREATE FUNCTION pg_temp.u(prefix TEXT, n INT, k INT DEFAULT 0) RETURNS UUID LANGUAGE sql IMMUTABLE AS $$")
    w("  SELECT (prefix || '-0000-4000-8000-' || lpad(n::TEXT, 6, '0') || lpad(k::TEXT, 6, '0'))::UUID $$;")
    w("CREATE FUNCTION pg_temp.v9(id UUID, prefix TEXT) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$")
    w("  SELECT left(id::TEXT, 8) = prefix AND substr(id::TEXT, 25, 6) BETWEEN '000101' AND '000200' $$;")
    w("")
    w("-- 0. Xoa du lieu la cua dai v9 (khong dung toi du lieu khac).")
    for stmt in [
        "DELETE FROM banking.account_monthly_summary WHERE pg_temp.v9(account_id, '75200000')",
        "DELETE FROM banking.account_holder WHERE pg_temp.v9(id, '75300000')",
        "DELETE FROM banking.account WHERE pg_temp.v9(id, '75200000')",
        "DELETE FROM banking.credit_facility WHERE pg_temp.v9(id, '58200000')",
        "DELETE FROM banking.credit_report WHERE pg_temp.v9(id, '58100000')",
        "DELETE FROM credit.collateral WHERE pg_temp.v9(id, '77100000')",
        "DELETE FROM credit.existing_obligation WHERE pg_temp.v9(id, '0b100000')",
        "DELETE FROM credit.customer_exposure WHERE pg_temp.v9(id, '75500000')",
        "DELETE FROM credit.loan_account WHERE pg_temp.v9(id, '75400000')",
        "DELETE FROM credit.case_related_party WHERE pg_temp.v9(loan_application_id, '75000000')",
        "DELETE FROM document.extracted_field WHERE pg_temp.v9(id, '57390000')",
        "DELETE FROM document.document_version WHERE pg_temp.v9(id, '57190000')",
        "DELETE FROM document.document WHERE pg_temp.v9(id, '57090000')",
        "DELETE FROM storage.object_metadata WHERE pg_temp.v9(id, '45690000')",
        "DELETE FROM customer.kyc_assessment WHERE pg_temp.v9(id, '5b100000')",
        "DELETE FROM credit.sme_financial_year WHERE pg_temp.v9(customer_id, '56000000')",
    ]:
        w(stmt + ";")
    w("")

    def vnd(x) -> str:
        return f"{int(x)}"

    # 1. party / organization_profile / customer (khach chinh k=0, ben lien quan k=2)
    parties = []
    for s in specs:
        n = s["n"]
        parties.append((n, 0, s["name"], f"0319009{n}", s["industry_code"], f"CIF-SME-{n}",
                        "VERIFIED" if s["kyc"] is not None else "PENDING"))
        if s["related"]:
            parties.append((n, 2, f"Cong ty TNHH Lien quan {n} (mau benchmark v9, ben lien quan)", f"0319019{n}", "4649",
                            f"CIF-SME-{n}-LQ", "VERIFIED"))
    vals = ",\n ".join(f"({n}, {k}, {q(nm)}, {q(tax)}, {q(ind)}, {q(cif)}, {q(kyc)})"
                       for n, k, nm, tax, ind, cif, kyc in parties)
    w("CREATE TEMP TABLE v9_party (n INT, k INT, legal_name TEXT, tax_code TEXT, industry TEXT, cif TEXT, kyc_status TEXT) ON COMMIT DROP;")
    w(f"INSERT INTO v9_party VALUES\n {vals};")
    w(f"""INSERT INTO customer.party (id, party_type, display_name, status, created_at, created_by, updated_at, updated_by, version)
SELECT pg_temp.u('55000000', n, k), 'ORGANIZATION', legal_name, 'ACTIVE', now(), {OFF}, now(), {OFF}, 1 FROM v9_party
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;""")
    w("""INSERT INTO customer.organization_profile (party_id, legal_name, trading_name, business_type, registration_number_hash,
    tax_code_hash, incorporation_date, industry_code, legal_representative_party_id, updated_at)
SELECT pg_temp.u('55000000', n, k), legal_name, legal_name, 'JSC',
       encode(sha256(convert_to('REG-' || tax_code, 'UTF8')), 'hex'), encode(sha256(convert_to(tax_code, 'UTF8')), 'hex'),
       DATE '2012-01-01' + ((n % 40) * 97), industry, NULL, now() FROM v9_party
ON CONFLICT (party_id) DO UPDATE SET legal_name = EXCLUDED.legal_name, trading_name = EXCLUDED.trading_name,
    industry_code = EXCLUDED.industry_code, incorporation_date = EXCLUDED.incorporation_date, updated_at = now();""")
    w("""INSERT INTO customer.customer (id, party_id, customer_number, customer_segment, home_branch_id, relationship_manager_id,
    onboarding_date, kyc_status, risk_rating, risk_rating_as_of, status, created_at, updated_at, version)
SELECT pg_temp.u('56000000', n, k), pg_temp.u('55000000', n, k), cif, 'SME',
       '30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
       DATE '2020-01-01' + (n * 7), kyc_status, NULL, NULL, 'ACTIVE', now(), now(), 1 FROM v9_party
ON CONFLICT (id) DO UPDATE SET customer_number = EXCLUDED.customer_number, kyc_status = EXCLUDED.kyc_status, updated_at = now();""")
    w("")

    # 2. loan_application: k=0 ho so de nghi, k=1 khoan vay cu cua khach, k=2 khoan vay cu cua ben lien quan
    apps = []
    for s in specs:
        n = s["n"]
        apps.append(f"({n}, 0, 0, {q(f'HSV-2026-09{n}')}, {vnd(s['amount'])}, {s['term_months']}, 'CHECKING')")
        if s["bank"]["loan"] > 0:
            apps.append(f"({n}, 1, 0, {q(f'HSV-2025-09{n}')}, {vnd(s['bank']['loan'] * 5 // 4)}, 36, 'APPROVED')")
        if s["related"] and s["related"]["loan"] > 0:
            apps.append(f"({n}, 2, 2, {q(f'HSV-2025-19{n}')}, {vnd(s['related']['loan'] * 5 // 4)}, 36, 'APPROVED')")
    w("CREATE TEMP TABLE v9_app (n INT, k INT, ck INT, app_no TEXT, amount NUMERIC, term INT, status TEXT) ON COMMIT DROP;")
    w("INSERT INTO v9_app VALUES\n " + ",\n ".join(apps) + ";")
    w(f"""INSERT INTO credit.loan_application (id, application_number, primary_customer_id, product_id, requested_amount, currency,
    requested_term_months, loan_purpose, interest_rate_assumption, repayment_method, status, assigned_employee_id,
    submitted_at, created_at, created_by, updated_at, updated_by, version, approval_tier, withdraw_reason)
SELECT pg_temp.u('75000000', n, k), app_no, pg_temp.u('56000000', n, ck), '45900000-0000-4000-8000-000000000001',
       amount, 'VND', term, 'WORKING_CAPITAL', 0.09500000, 'INTEREST_MONTHLY_PRINCIPAL_AT_MATURITY', status,
       {OFF}, NULL, now(), {OFF}, now(), {OFF}, 1, NULL, NULL FROM v9_app
ON CONFLICT (id) DO UPDATE SET requested_amount = EXCLUDED.requested_amount, requested_term_months = EXCLUDED.requested_term_months,
    status = EXCLUDED.status, primary_customer_id = EXCLUDED.primary_customer_id;""")
    w("""INSERT INTO credit.loan_party (id, loan_application_id, party_id, party_role, created_at)
SELECT pg_temp.u('75100000', n, k), pg_temp.u('75000000', n, k), pg_temp.u('55000000', n, ck), 'PRIMARY_BORROWER', now() FROM v9_app
ON CONFLICT (id) DO NOTHING;""")
    w("")

    # 3. loan_account (du no tai NH) + customer_exposure
    la = []
    for s in specs:
        n = s["n"]
        if s["bank"]["loan"] > 0:
            la.append(f"({n}, 1, {vnd(s['bank']['loan'] * 5 // 4)}, {vnd(s['bank']['loan'])})")
        if s["related"] and s["related"]["loan"] > 0:
            la.append(f"({n}, 2, {vnd(s['related']['loan'] * 5 // 4)}, {vnd(s['related']['loan'])})")
    if la:
        w("INSERT INTO credit.loan_account (id, loan_application_id, account_number_masked, account_number_hash, principal_amount,")
        w("    outstanding_principal, interest_rate, disbursement_date, maturity_date, status, created_at, updated_at)")
        w("SELECT pg_temp.u('75400000', v.n, v.k), pg_temp.u('75000000', v.n, v.k), '******9' || v.n || v.k,")
        w("       encode(sha256(convert_to('BM9-LOAN-' || v.n || '-' || v.k, 'UTF8')), 'hex'), v.principal, v.outstanding, 0.09500000,")
        w("       current_date - 365, current_date + 730, 'ACTIVE', now(), now()")
        w("FROM (VALUES " + ", ".join(la) + ") AS v(n, k, principal, outstanding);")
    ex = []
    for s in specs:
        n = s["n"]
        for k, key, typ in [(1, "undrawn", "UNDRAWN_LIMIT"), (2, "guarantee", "GUARANTEE"), (3, "lc", "LC")]:
            if s["bank"][key] > 0:
                ex.append(f"({n}, {k}, 0, '{typ}', {vnd(s['bank'][key])})")
        if s["related"] and s["related"]["undrawn"] > 0:
            ex.append(f"({n}, 11, 2, 'UNDRAWN_LIMIT', {vnd(s['related']['undrawn'])})")
    if ex:
        w("INSERT INTO credit.customer_exposure (id, customer_id, exposure_type, amount, as_of_date, source)")
        w("SELECT pg_temp.u('75500000', v.n, v.k), pg_temp.u('56000000', v.n, v.ck), v.typ, v.amount, current_date, 'SEED'")
        w("FROM (VALUES " + ", ".join(ex) + ") AS v(n, k, ck, typ, amount);")
    rp = [s for s in specs if s["related"]]
    if rp:
        w("INSERT INTO credit.case_related_party (loan_application_id, party_id, proposed_by_ai, status, basis, decided_by, decided_at, created_at)")
        w("SELECT pg_temp.u('75000000', v.n, 0), pg_temp.u('55000000', v.n, 2), FALSE, v.status, v.basis, " + OFF + ", now(), now()")
        w("FROM (VALUES " + ", ".join(
            f"({s['n']}, {q(s['related']['status'])}, "
            + (q("Cung chu so huu 55% von dieu le (du lieu mau benchmark v9)") if s["related"]["status"] == "CONFIRMED"
               else q("Khong cung chu so huu, khong bao lanh cheo; da doi chieu DKKD (du lieu mau benchmark v9)")) + ")"
            for s in rp) + ") AS v(n, status, basis);")
    w("")

    # 4. BCTC + DSCR (document.extracted_field dscr/prin/int)
    fins = [s for s in specs if s["fin"]]
    w("INSERT INTO credit.sme_financial_year (customer_id, fiscal_year, revenue, ebitda, total_debt, equity, current_assets,")
    w("    current_liabilities, source_ref, missing_fields)")
    w("SELECT pg_temp.u('56000000', v.n, 0), 2025, v.rev, v.ebitda, v.debt, v.eq, v.ca, v.cl, 'DU_LIEU_MAU benchmark v9', '{}'")
    w("FROM (VALUES " + ",\n ".join(
        f"({s['n']}, {vnd(f['revenue'])}, {vnd(f['ebitda'])}, {vnd(f['total_debt'])}, {vnd(f['equity'])}, "
        f"{vnd(f['current_assets'])}, {vnd(f['current_liabilities'])})" for s in fins for f in [s["fin"]])
      + ") AS v(n, rev, ebitda, debt, eq, ca, cl);")
    docs = [s for s in specs if s["dscr_doc"]]
    w(f"""INSERT INTO storage.object_metadata (id, bucket_name, object_key, object_version_id, etag, sha256, size_bytes, mime_type,
    storage_class, encryption_type, retention_until, legal_hold, created_by, created_at, deleted_at)
SELECT pg_temp.u('45690000', v.n, 0), 'customer-documents', 'seed/benchmark-v9/' || v.n || '/phuong-an-tra-no.pdf', NULL, NULL,
       repeat('0', 64), 0, 'application/pdf', 'STANDARD', 'SSE-S3', NULL, FALSE, {OFF}, now(), NULL
FROM (VALUES {", ".join(f"({s['n']})" for s in docs)}) AS v(n);""")
    w(f"""INSERT INTO document.document (id, document_type, document_subtype, title, owner_party_id, classification, document_date,
    valid_from, valid_until, verification_status, processing_status, created_by, created_at, updated_at, version)
SELECT pg_temp.u('57090000', v.n, 0), 'BUSINESS_PLAN', NULL, 'Phuong an tra no (du lieu mau benchmark v9)',
       pg_temp.u('55000000', v.n, 0), 'CONFIDENTIAL', current_date - 10, NULL, NULL, 'VERIFIED', 'COMPLETED', {OFF}, now(), now(), 1
FROM (VALUES {", ".join(f"({s['n']})" for s in docs)}) AS v(n);""")
    w(f"""INSERT INTO document.document_version (id, document_id, version_number, original_object_id, original_filename, mime_type,
    file_size, sha256, uploaded_by, uploaded_at, scan_status, is_current, created_at)
SELECT pg_temp.u('57190000', v.n, 0), pg_temp.u('57090000', v.n, 0), 1, pg_temp.u('45690000', v.n, 0), 'phuong-an-tra-no.pdf',
       'application/pdf', 0, repeat('0', 64), {OFF}, now(), 'CLEAN', TRUE, now()
FROM (VALUES {", ".join(f"({s['n']})" for s in docs)}) AS v(n);""")
    ef = []
    for s in docs:
        d = s["dscr_doc"]
        ef.append(f"({s['n']}, 1, 'dscr', 'RATIO', {d['recorded']:.2f})")
        ef.append(f"({s['n']}, 2, 'prin', 'MONEY', {vnd(d['prin'])})")
        ef.append(f"({s['n']}, 3, 'int', 'MONEY', {vnd(d['int'])})")
    w(f"""INSERT INTO document.extracted_field (id, document_version_id, field_name, value_type, ocr_value_text, normalized_value_text,
    corrected_value_text, value_number, value_date, page_number, bounding_box, source_text, confidence, verification_status,
    verified_by, verified_at, verification_reason, created_at, updated_at, source_type)
SELECT pg_temp.u('57390000', v.n, v.k), pg_temp.u('57190000', v.n, 0), v.f, v.typ, v.val::TEXT, v.val::TEXT, NULL, v.val, NULL, 1,
       NULL, 'Du lieu mau benchmark v9 · ' || v.f, 0.95000, 'CONFIRMED', {OFF}, now(), NULL, now(), now(), 'AI_OCR'
FROM (VALUES {", ".join(ef)}) AS v(n, k, f, typ, val);""")
    w("")

    # 5. KYC/AML (khong co dong = chua sang loc)
    ky = [s for s in specs if s["kyc"]]
    w("INSERT INTO customer.kyc_assessment (id, customer_id, assessment_date, kyc_status, aml_risk_level, pep_status,")
    w("    sanction_status, beneficial_owner_verified, source_system, assessment_payload, created_at)")
    w("SELECT pg_temp.u('5b100000', v.n, 0), pg_temp.u('56000000', v.n, 0), now(), 'VERIFIED',")
    w("       CASE WHEN v.s = 'CLEAR' THEN 'LOW' ELSE 'HIGH' END, 'NOT_PEP', v.s, TRUE, 'DU_LIEU_MAU',")
    w("       '{\"data_label\":\"DU_LIEU_MAU\",\"note\":\"benchmark v9, chua tra cuu he thong that\"}'::jsonb, now()")
    w("FROM (VALUES " + ", ".join(f"({s['n']}, {q(s['kyc'])})" for s in ky) + ") AS v(n, s);")
    w("")

    # 6. Du no TCTD khac + CIC
    ob = [(s["n"], x) for s in specs for x in s["other_lenders"]]
    if ob:
        w("INSERT INTO credit.existing_obligation (id, loan_application_id, party_id, lender_name, obligation_type,")
        w("    outstanding_balance, monthly_payment, credit_limit, currency, verified_status, source_type, as_of_date, created_at)")
        w("SELECT pg_temp.u('0b100000', v.n, v.k), pg_temp.u('75000000', v.n, 0), pg_temp.u('55000000', v.n, 0), v.lender, 'TERM_LOAN',")
        w("       v.bal, round(v.bal / 50), v.bal, 'VND', 'VERIFIED', 'CREDIT_REPORT', current_date, now()")
        w("FROM (VALUES " + ", ".join(f"({n}, {x['k']}, {q(x['lender'])}, {vnd(x['balance'])})" for n, x in ob)
          + ") AS v(n, k, lender, bal);")
    cic = [s for s in specs if s["cic"]]
    w("INSERT INTO banking.credit_report (id, customer_id, provider, report_reference, requested_at, report_as_of_date,")
    w("    risk_summary, storage_object_id, created_at, looked_up_by, consent_id, valid_until, source)")
    w("SELECT pg_temp.u('58100000', v.n, 0), pg_temp.u('56000000', v.n, 0), 'CIC', 'CIC-SIM-BM9-' || v.n,")
    w("       now() - make_interval(days => v.age), current_date - v.age,")
    w("       jsonb_build_object('debt_group', v.grp::TEXT, 'source_label', 'He thong CIC (gia lap) · du lieu mau benchmark v9'),")
    w("       NULL, now(), '10000000-0000-4000-8000-000000000001', NULL, current_date - v.age + 29, 'SIMULATED'")
    w("FROM (VALUES " + ", ".join(f"({s['n']}, {s['cic']['age_days']}, {s['cic']['group']})" for s in cic)
      + ") AS v(n, age, grp);")
    fac = [(s["n"], x) for s in specs if s["cic"] for x in s["other_lenders"]]
    w("INSERT INTO banking.credit_facility (id, credit_report_id, lender_name, facility_type, credit_limit, outstanding_balance,")
    w("    monthly_obligation, overdue_days, debt_group, currency, as_of_date, created_at)")
    w("SELECT pg_temp.u('58200000', v.n, v.k), pg_temp.u('58100000', v.n, 0), v.lender, 'TERM_LOAN', NULL, v.bal, NULL,")
    w("       v.overdue, v.grp::TEXT, 'VND', current_date - v.age, now()")
    w("FROM (VALUES " + ", ".join(
        f"({n}, {x['k']}, {q(x['lender'])}, {vnd(x['balance'])}, {x['overdue_days']}, {x['group']}, "
        f"{next(s['cic']['age_days'] for s in specs if s['n'] == n)})" for n, x in fac)
      + ") AS v(n, k, lender, bal, overdue, grp, age);")
    w("")

    # 7. TSBD
    co = [(s["n"], c) for s in specs for c in s["collateral"]]
    w("INSERT INTO credit.collateral (id, loan_application_id, owner_party_id, collateral_type, description, declared_value,")
    w("    appraised_value, eligible_value, currency, valuation_date, valuation_status, ownership_verification_status,")
    w("    created_at, updated_at, version, on_leased_land)")
    w("SELECT pg_temp.u('77100000', v.n, v.k), pg_temp.u('75000000', v.n, 0), pg_temp.u('55000000', v.n, 0), v.typ,")
    w("       v.descr || ' (du lieu mau benchmark v9)', v.val, v.val, v.val, 'VND', current_date - 20, 'APPRAISED', v.own,")
    w("       now() + make_interval(secs => v.k), now(), 1, FALSE")
    w("FROM (VALUES " + ",\n ".join(f"({n}, {c['k']}, {q(c['type'])}, {q(c['desc'])}, {vnd(c['value'])}, {q(c['legal'])})"
                                    for n, c in co) + ") AS v(n, k, typ, descr, val, own);")
    w("")

    # 8. Tai khoan thanh toan + tien ve 12 thang (thang moc = thang lon nhat hien co ngoai dai v9, de khong
    #    lam lech cua so 12 thang cua khach khac trong get_annual_inflow).
    acc = [s for s in specs if s["account"]]
    w(f"""INSERT INTO banking.account (id, account_number_masked, account_number_hash, account_type, currency, branch_id, status,
    opened_at, closed_at, current_balance, balance_as_of, created_at, updated_at, version)
SELECT pg_temp.u('75200000', v.n, 0), '******9' || v.n, encode(sha256(convert_to('BM9-ACC-' || v.n, 'UTF8')), 'hex'),
       'PAYMENT', 'VND', '30000000-0000-4000-8000-000000000002', 'ACTIVE', now() - interval '3 years', NULL, 5e9, now(), now(), now(), 1
FROM (VALUES {", ".join(f"({s['n']})" for s in acc)}) AS v(n);""")
    w(f"""INSERT INTO banking.account_holder (id, account_id, party_id, holder_role, valid_from, valid_until, created_at)
SELECT pg_temp.u('75300000', v.n, 0), pg_temp.u('75200000', v.n, 0), pg_temp.u('55000000', v.n, 0), 'PRIMARY', current_date - 1000, NULL, now()
FROM (VALUES {", ".join(f"({s['n']})" for s in acc)}) AS v(n);""")
    inflow_rows = []
    for s in acc:
        rev = s["fin"]["revenue"] if s["fin"] else 300 * B
        monthly = round(F(rev) * F(str(s["inflow_ratio"])) / 12)
        inflow_rows.append(f"({s['n']}, {monthly})")
    w(f"""INSERT INTO banking.account_monthly_summary (account_id, year_month, total_inflow, total_outflow, salary_inflow,
    loan_payment, cash_deposit, average_balance, minimum_balance, maximum_balance, transaction_count, computed_at)
SELECT pg_temp.u('75200000', v.n, 0), (anchor.m - g.m * interval '1 month')::date, v.inflow, round(v.inflow * 0.95), 0, 0, 0,
       5e9, 3e9, 8e9, 120, now()
FROM (VALUES {", ".join(inflow_rows)}) AS v(n, inflow),
     (SELECT coalesce(max(year_month), date_trunc('month', current_date)::date) AS m FROM banking.account_monthly_summary) AS anchor,
     generate_series(0, 11) AS g(m);""")
    w("COMMIT;")
    return "\n".join(L) + "\n"


def main() -> None:
    specs = build_specs()
    SPECS.write_text(json.dumps({"version": "v9", "rng_seed": RNG_SEED, "unit": "VND",
                                 "note": "Tham số thuần (không có đáp án). Sinh bởi gen_cases.py; oracle.py đọc file này.",
                                 "cases": specs}, ensure_ascii=False, indent=1))
    SEED.write_text(seed_sql(specs))
    print(f"đã ghi {SPECS.relative_to(ROOT)} ({len(specs)} ca) và {SEED.relative_to(ROOT)}")
    sys.path.insert(0, str(HERE))
    import oracle  # noqa: E402  (oracle chỉ đọc specs, không import mã engine)
    oracle.main()


if __name__ == "__main__":
    main()
