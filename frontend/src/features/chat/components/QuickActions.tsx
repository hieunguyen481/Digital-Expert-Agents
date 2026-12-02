import { AlertOutlined, FileSearchOutlined, FolderOpenOutlined, FundOutlined, ThunderboltOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';
import styles from './QuickActions.module.css';

/**
 * Nút lệnh nhanh dưới ô chat khi đã chọn hồ sơ. Mỗi nút gửi một câu lệnh thường vào cuộc trò chuyện, nên đi qua đúng
 * định tuyến và phân quyền của chat (vai không đủ quyền chạy đội agent nhận lời từ chối có lý do). AI chỉ đề xuất;
 * thay đổi chỉ xảy ra khi người đúng vai bấm Xác nhận trên thẻ đề xuất.
 */
export const QUICK_COMMANDS = [
  {
    id: 'run', label: 'Chạy đội agent', icon: ThunderboltOutlined,
    prompt: 'Phân tích lại hồ sơ này bằng cả đội agent: thẩm định tín dụng, kiểm tra tuân thủ chính sách và đề xuất hạn mức',
  },
  { id: 'flags', label: 'Cờ rủi ro', icon: AlertOutlined, prompt: 'Hồ sơ này có cờ rủi ro hay điều kiện kèm theo nào cần lưu ý?' },
  { id: 'docs', label: 'Tài liệu còn thiếu', icon: FileSearchOutlined, prompt: 'Hồ sơ này còn thiếu tài liệu nào, cần yêu cầu khách bổ sung gì và vì sao?' },
  { id: 'metrics', label: 'DSCR, LTV', icon: FundOutlined, prompt: 'Chỉ số DSCR và LTV của hồ sơ này là bao nhiêu, so với ngưỡng chính sách?' },
] as const;

export function QuickActions({ loanId, onCommand, disabled }: { loanId: string; onCommand: (prompt: string) => void; disabled?: boolean }) {
  return (
    <div className={styles.bar} role="toolbar" aria-label="Lệnh nhanh cho hồ sơ đang chọn" data-testid="chat-quick-actions">
      {QUICK_COMMANDS.map((c) => (
        <button key={c.id} type="button" className={`${styles.chip} ${c.id === 'run' ? styles.primary : ''}`} disabled={disabled}
          onClick={() => onCommand(c.prompt)} data-testid={`quick-${c.id}`}>
          <c.icon aria-hidden />{c.label}
        </button>
      ))}
      <Link className={styles.chip} to={`/ho-so-vay/${loanId}`} data-testid="quick-open"><FolderOpenOutlined aria-hidden />Mở trang hồ sơ</Link>
    </div>
  );
}
