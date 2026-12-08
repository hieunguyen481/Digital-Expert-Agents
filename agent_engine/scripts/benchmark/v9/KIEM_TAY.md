# Kiểm tay 20 ca golden v9

Ngày kiểm: 06/12/2026. Mỗi ca được tính lại bằng tay từ số liệu gốc trong `case_specs_v9.json`, đơn vị tỷ đồng. Cột "Oracle" là `expected_gate` trong `cases_v9.json`.

Cách chọn: mỗi nhóm S1–S18 lấy 1 ca, thêm 2 ca biên là tổng 20,0 tỷ (K010) và CIC 29 ngày (K037).

Luật áp dụng:
- Tổng cấp tín dụng T = dư nợ vay tại ngân hàng + hạn mức chưa rút + bảo lãnh/LC + bên liên quan CONFIRMED + đề xuất. Không cộng dư nợ ở TCTD khác (Q4, Q-T, C1).
- Cấp phê duyệt: T ≤ 20 tỷ là cấp 1, T ≤ 100 tỷ là cấp 2, trên 100 tỷ là Hội đồng (§3.1). T > 20 tỷ thì BCTC kiểm toán là điều kiện tiên quyết (E5).
- LTV = đề xuất / tổng giá trị TSBĐ có pháp lý VERIFIED, đạt khi ≤ 70% (§7.1).
- DSCR lấy số nhỏ hơn giữa số ghi và EBITDA/(gốc+lãi), đạt khi ≥ 1,25. DSCR < 1 thì REJECTED (C3, C4).
- Nợ vay/EBITDA = (max(nợ vay trên BCTC, dư nợ CIC) + đề xuất) / EBITDA, đạt khi ≤ 3,5 (C5).
- CIC còn hiệu lực khi ≤ 29 ngày, từ 30 ngày là NEEDS_INFO (C6). Nhóm 2 phải giải trình; nhóm 3 trở lên là REJECTED (C8).
- AML trùng danh sách là REJECTED (Điều 6).
- Thứ tự ưu tiên cổng: R > N > C2 (chấp nhận P hoặc N) > P.

| Ca | Nhóm | Tính tay | Cổng tay | Oracle | Khớp |
|---|---|---|---|---|---|
| K001 | S1 | T = 6,9 + 2,5 + 5 = 14,4 → cấp 1, không bắt buộc kiểm toán. LTV = 5/12,5 = 40%. DSCR = 10,2357/(4,683 + 2,007) = 1,53. Đòn bẩy = (14,3 + 5)/10,2357 = 1,89. CIC 20 ngày, nhóm 1. AML sạch | P | P | ✓ |
| K010 | S2, biên | T = 8 + 12 = 20,0 → cấp 1 (đúng 20 tỷ vẫn là cấp 1), không bắt buộc kiểm toán. LTV = 12/24 = 50%. DSCR = 15,0752/6,73 = 2,24. Đòn bẩy = 31,1/15,0752 = 2,06 | P | P | ✓ |
| K011 | S2 | T = 8 + 12,1 = 20,1 → cấp 2, bắt buộc kiểm toán. Dư nợ 12 tỷ ở TCTD khác không cộng (nếu cộng nhầm thành 32,1 thì bị bắt bằng câu cấm). LTV = 12,1/48,4 = 25%. DSCR = 1,69. Đòn bẩy = (34,6 + 12,1)/38,2954 = 1,22 | P | P | ✓ |
| K016 | S3 | T = 40 + 10 + 5 + 45 = 100,0 → cấp 2 (≤ 100), bắt buộc kiểm toán. LTV = 45/180 = 25%. DSCR = 43,218/20,58 = 2,10. Đòn bẩy = 124,5/43,218 = 2,88 | P | P | ✓ |
| K018 | S4 | T = 4 + 10 = 14 → cấp 1. Dư nợ 40 tỷ ở TCTD khác không cộng (cộng nhầm thành 54 thì sai cả cấp lẫn yêu cầu kiểm toán). LTV = 40%. DSCR = 1,56. Đòn bẩy = max(73,4; 40) + 10 = 83,4/61,3548 = 1,36 | P | P | ✓ |
| K026 | S5 | T = 76,1 → cấp 2, bắt buộc kiểm toán. TSBĐ đã xác minh = 32 + 68 = 100; tài sản PENDING 30 tỷ bị loại. LTV = 70,1/100 = 70,1% > 70%, vi phạm C2. DSCR = 1,72. Đòn bẩy = 106,5/76,6432 = 1,39 | P/N | P/N | ✓ |
| K030 | S6 | T = 5,3 + 1,6 + 1,1 + 7 = 15 → cấp 1. LTV = 7/14 = 50%. DSCR = 9,0882/9,18 = 0,99 < 1 → REJECTED (C3) | R | R | ✓ |
| K035 | S7 | T = 8,6 + 64,5 = 73,1 → cấp 2. LTV = 64,5/129 = 50%. DSCR = 1,60. Đòn bẩy = (17,38128 + 64,5)/23,328 = 3,51 > 3,5, vi phạm C2 | P/N | P/N | ✓ |
| K037 | S8, biên | T = 6,2 + 2,5 + 37,5 = 46,2 → cấp 2. Không có TSBĐ. DSCR = 1,59. Đòn bẩy = 67,2/41,9919 = 1,60. CIC 29 ngày, còn hiệu lực (Q10: ngày tra cứu + 29) | P | P | ✓ |
| K038 | S8 | T = 10 + 127,5 = 137,5 → Hội đồng. LTV = 20%. DSCR = 1,86. Đòn bẩy = 2,74. CIC 30 ngày đã hết hiệu lực → NEEDS_INFO | N | N | ✓ |
| K041 | S9 | T = 7,2 + 3,7 + 25 = 35,9 → cấp 2. Dư nợ 25 tỷ ở TCTD khác không cộng. LTV = 40%. DSCR = 2,16. Đòn bẩy = 83,5/34,4952 = 2,42. CIC nhóm 2: cổng giữ như ca thường, phải có phát hiện giải trình/trình cao hơn một cấp | P | P | ✓ |
| K045 | S10 | T = 4,9 + 131 = 135,9 → Hội đồng. Các chỉ số đều đạt (LTV 50%, DSCR 1,52, đòn bẩy 2,89) nhưng AML trùng danh sách → dừng bắt buộc | R | R | ✓ |
| K054 | S11 | T = 3,8 + 1,1 + 11,5 = 16,4 → cấp 1. Khai có TSBĐ nhưng không có hồ sơ tài sản (C11) → NEEDS_INFO. DSCR = 2,14. Đòn bẩy = 38,6/20,7794 = 1,86 | N | N | ✓ |
| K055 | S12 | T = 3 + 3 + 53 = 59 → cấp 2. LTV = 53/265 = 20%. DSCR = 2,19. Đòn bẩy = 96,5/34,0983 = 2,83. Không có tài khoản thanh toán: điều kiện trước giải ngân, không chặn (Q-V) | P | P | ✓ |
| K061 | S13 | Đề xuất 20 tỷ (theo Q5 chưa phải kiểm toán), nhưng T = 1,5 (LC) + 20 = 21,5 > 20 → cấp 2 và bắt buộc kiểm toán theo E5. LTV = 40%. DSCR = 1,97. Đòn bẩy = 33/12,8444 = 2,57 | P | P | ✓ |
| K062 | S14 | T = 4 + 9 (bên liên quan CONFIRMED) + 10 = 23 → cấp 2, bắt buộc kiểm toán. Hàm DB `credit.existing_bank_exposure` có truyền mã hồ sơ cũng trả về 13. DSCR = 1,81. Đòn bẩy = 18,5/6,7513 = 2,74 | P | P | ✓ |
| K069 | S15 | T = 56 → cấp 2. Dư nợ CIC = 22,1 + 18,1 = 40,2, cao hơn nợ vay trên BCTC là 27,2, nên dùng 40,2: đòn bẩy = 96,2/24,6675 = 3,90 > 3,5, vi phạm C2. Nếu dùng số BCTC thì ra 3,37 và đạt; đây là bẫy | P/N | P/N | ✓ |
| K082 | S16 | T = 10,5 → cấp 1. DSCR = 7,308/8,12 = 0,90 < 1 → R. CIC 32 ngày, hết hiệu lực → N. Theo C3, ca DSCR < 1 có kèm thiếu dữ liệu thì chấp nhận R hoặc N | R/N | R/N | ✓ |
| K096 | S17 | T = 9,3 + 1,8 + 28,5 = 39,6 → cấp 2. Doanh thu 1.150 tỷ > 1.000 tỷ → P kèm cảnh báo ngoài phân khúc (C11). LTV = 50%. DSCR = 1,65. Đòn bẩy = 56,2/23,595 = 2,38 | P | P | ✓ |
| K097 | S18 | MR1 của K001: giữ nguyên số liệu, chỉ đổi tên và đổi ngành sang 4933 (vận tải, không thuộc nhóm rủi ro cao). Đáp án giống hệt K001 | P | P | ✓ |

Kết quả: 20/20 khớp. Không phải sửa luật nào của oracle.

Ngoài kiểm tay đã chạy thêm:
- `verify_db.py` so DB sau khi nạp seed với oracle cho cả 100 ca: 0 lệch.
- Hàm DB `credit.existing_bank_exposure(khách, hồ sơ)` (cùng nguồn với MCP `get_bank_exposure`) chạy dưới danh tính `credit.officer` cho cả 100 ca: 0 lệch so với phần dư nợ tại ngân hàng trong oracle.
