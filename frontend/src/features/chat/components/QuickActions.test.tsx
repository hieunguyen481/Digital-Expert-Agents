import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QUICK_COMMANDS, QuickActions } from './QuickActions';

describe('QuickActions', () => {
  it('mỗi nút gửi đúng câu lệnh; nút mở hồ sơ trỏ tới trang hồ sơ', () => {
    const onCommand = vi.fn();
    render(<MemoryRouter><QuickActions loanId="L1" onCommand={onCommand} /></MemoryRouter>);
    fireEvent.click(screen.getByTestId('quick-run'));
    expect(onCommand).toHaveBeenCalledWith(QUICK_COMMANDS[0].prompt);
    expect(QUICK_COMMANDS[0].prompt).toMatch(/^Phân tích lại/);
    expect(screen.getByTestId('quick-open').getAttribute('href')).toBe('/ho-so-vay/L1');
  });

  it('khóa các nút lệnh khi đang trả lời', () => {
    render(<MemoryRouter><QuickActions loanId="L1" onCommand={vi.fn()} disabled /></MemoryRouter>);
    expect((screen.getByTestId('quick-flags') as HTMLButtonElement).disabled).toBe(true);
  });
});
