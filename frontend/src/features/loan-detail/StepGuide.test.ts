import { describe, expect, it } from 'vitest';
import { stepGuide } from './StepGuide';

describe('stepGuide', () => {
  it('QHKH giữ hồ sơ bị trả về: đọc lý do, sửa đề xuất, gửi Hỗ trợ tín dụng; đội agent là tùy chọn', () => {
    const g = stepGuide('qhkh', 'RETURNED_TO_RM', true, 'Cán bộ')!;
    expect(g.steps.join(' ')).toMatch(/Tải tài liệu bổ sung.*Sửa đề xuất.*Gửi Hỗ trợ tín dụng/);
    expect(g.note).toMatch(/tùy chọn/);
  });
  it('bản nháp dùng nút Tiếp tục soạn đề xuất', () => {
    expect(stepGuide('qhkh', 'DRAFT', true, null)!.steps[0]).toMatch(/Tiếp tục soạn đề xuất/);
  });
  it('không giữ bước thì chỉ xem, nêu bước và người giữ', () => {
    const g = stepGuide('qhkh', 'APPRAISAL', false, 'Chuyên viên Thẩm định')!;
    expect(g.title).toContain('Chuyên viên Thẩm định');
    expect(g.steps[0]).toMatch(/chỉ mở cho người đang giữ bước/);
  });
  it('cấp phê duyệt: bấm Quyết định, lý do bắt buộc', () => {
    expect(stepGuide('pheduyet', 'APPROVAL', true, null)!.steps.join(' ')).toMatch(/Quyết định.*lý do/);
  });
});
