import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { loginAs } from './helpers';

/** Số bản ghi kiểm toán DEMO_ACCOUNT_SWITCH, đọc thẳng DB của stack. */
function switchAuditCount(): number {
  const out = execFileSync('docker', ['exec', 'bank-ai-workbench-postgres-1', 'psql', '-U', 'postgres', '-d', 'bank_ai', '-Atc',
    "select count(*) from audit.audit_event where action='DEMO_ACCOUNT_SWITCH'"], { encoding: 'utf8' });
  return Number(out.trim());
}

test.describe('chế độ demo đổi tài khoản', () => {
  test('Quản trị đổi thẳng qua từng vai rồi quay về; có nhật ký kiểm toán', async ({ page }) => {
    test.setTimeout(180_000);
    const before = switchAuditCount();
    await loginAs(page, 'quantri');
    const switcher = page.getByTestId('demo-switcher');
    await expect(switcher).toBeVisible();
    await switcher.click();
    const options = page.getByTestId('demo-option');
    await expect(options.first()).toBeVisible();
    const total = await options.count();
    expect(total).toBeGreaterThanOrEqual(8);
    const labels = await options.allTextContents();
    expect(labels.every((t) => t.includes('@example.local') && t.split(' · ').length === 3)).toBe(true);
    expect(labels.some((t) => t.includes('admin@example.local'))).toBe(false);
    await page.keyboard.press('Escape');

    // Đổi thẳng từ vai này sang vai kế tiếp, không quay về Quản trị; danh sách trong phiên demo bỏ tài khoản đang đóng.
    for (let i = 0; i < total; i++) {
      const email = labels[i].split(' · ')[2];
      await page.getByTestId('demo-switcher').click();
      const opts = page.getByTestId('demo-option');
      await expect(opts.first()).toBeVisible();
      if (i > 0) {
        expect(await opts.count()).toBe(total - 1);
        expect((await opts.allTextContents()).some((t) => t.includes(labels[i - 1].split(' · ')[2]))).toBe(false);
      }
      // Đổi vai nạp lại cả trang: chờ trang mới tải xong rồi mới kiểm tra, tránh bấm vào trang cũ đang bị thay.
      await Promise.all([page.waitForEvent('load'), opts.filter({ hasText: email }).first().click()]);
      await expect(page.getByTestId('demo-banner')).toContainText(email, { timeout: 30_000 });
      await expect(page.getByTestId('demo-banner')).toContainText('Đang demo với vai');
    }
    await page.getByTestId('demo-exit').click();
    await expect(page.getByTestId('demo-banner')).toHaveCount(0);
    await expect(page.getByTestId('demo-switcher')).toBeVisible({ timeout: 30_000 });
    expect(switchAuditCount()).toBe(before + total);
  });
});
