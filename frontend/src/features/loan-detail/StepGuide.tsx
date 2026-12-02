import type { UiRole } from '@/auth/roleFromMe';
import { STATUS_LABEL } from '@/features/my-work/format';
import styles from './loan-detail.module.css';

export interface Guide { title: string; steps: string[]; note?: string }

/**
 * "Bạn cần làm gì ở bước này": hướng dẫn ngắn theo vai và trạng thái, để người mới mở hồ sơ biết đọc trang từ đâu.
 * Chỉ mô tả các nút có sẵn trên trang; đội agent luôn ghi rõ là tùy chọn, cho ý kiến tham khảo.
 */
export function stepGuide(role: UiRole | null, status: string, canWrite: boolean, assignee: string | null): Guide | null {
  const agent = 'Chạy đội agent là tùy chọn: AI đọc hồ sơ và cho ý kiến tham khảo, kèm nguồn; người giữ bước vẫn là người quyết định.';
  if (role === 'kiemtoan') return { title: 'Chế độ chỉ đọc', steps: ['Xem quy trình, chỉ số, cờ, tờ trình và kết luận của đội agent.', 'Mở tab Nhật ký để xem ai đã làm gì, khi nào, lý do gì.'] };
  if (!canWrite) {
    const where = STATUS_LABEL[status] ?? status;
    return { title: `Hồ sơ đang ở bước “${where}”${assignee ? `, do ${assignee} giữ` : ''}`, steps: ['Bạn đang xem hồ sơ; các nút thao tác chỉ mở cho người đang giữ bước.', 'Khi hồ sơ cần bạn xử lý, nó sẽ xuất hiện trong Việc của tôi và có thông báo.'] };
  }
  if (role === 'qhkh' && (status === 'RETURNED_TO_RM' || status === 'DRAFT')) {
    return {
      title: status === 'DRAFT' ? 'Đề xuất đang ở bước của bạn: hoàn thiện và gửi' : 'Hồ sơ bị trả về bạn: sửa đề xuất và gửi lại',
      steps: [
        ...(status === 'RETURNED_TO_RM' ? ['Đọc lý do bị trả lại ở khung vàng; bấm Tải tài liệu bổ sung để nộp giấy tờ khách gửi.'] : []),
        `Bấm ${status === 'DRAFT' ? 'Tiếp tục soạn đề xuất' : 'Sửa đề xuất'} (góc phải trên) để chỉnh số tiền, kỳ hạn, tài sản và thông tin còn thiếu.`,
        'Ở cuối trang đề xuất, bấm Gửi Hỗ trợ tín dụng; khối Việc cần làm bên phải liệt kê điều còn thiếu.',
      ],
      note: agent,
    };
  }
  if (role === 'tdinh' && status === 'APPRAISAL') {
    return { title: 'Hồ sơ đang ở bước Thẩm định của bạn', steps: ['Đọc kết luận và phát hiện của đội agent; chạy lại nếu hồ sơ vừa thay đổi.', 'Xử lý từng mục trong khối Việc cần làm: xác nhận chỉ số, xử lý cờ, xác nhận hoặc bỏ đề xuất của AI.', 'Hoàn thiện tờ trình rồi bấm Trình Rủi ro.'], note: agent };
  }
  if (role === 'pheduyet' && (status === 'APPROVAL' || status === 'COUNCIL_SESSION')) {
    return { title: 'Hồ sơ đang chờ bạn quyết định', steps: ['Đọc kết luận của đội agent, tờ trình, chỉ số và các cờ.', 'Bấm Quyết định và chọn: phê duyệt, phê duyệt có điều kiện, từ chối hoặc trả lại bổ sung.', 'Ghi lý do (bắt buộc); quyết định được lưu vào nhật ký kiểm toán.'], note: 'Kết luận của đội agent chỉ là đề xuất; quyết định là của bạn.' };
  }
  return { title: 'Hồ sơ đang ở bước của bạn', steps: ['Khối Việc cần làm bên phải liệt kê việc còn lại ở bước này, theo thứ tự.', 'Khối Hành động chứa các nút chuyển bước dành cho vai của bạn.'], note: agent };
}

export function StepGuide({ guide }: { guide: Guide }) {
  return (
    <section className={styles.guide} aria-label="Bạn cần làm gì ở bước này" data-testid="step-guide">
      <p className={styles.guideTitle}>{guide.title}</p>
      <ol className={styles.guideSteps}>{guide.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      {guide.note && <p className={styles.guideNote}>{guide.note}</p>}
    </section>
  );
}
