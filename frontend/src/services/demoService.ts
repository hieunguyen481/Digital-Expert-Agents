import { getAdminAccessToken } from '@/auth/keycloak';
import apiClient from '@/services/apiClient';

export interface DemoAccount {
  email: string;
  full_name: string;
  roles: string[];
}
export interface DemoToken {
  access_token: string;
  expires_in: number;
  account: DemoAccount;
}

/** Chế độ demo tắt thì backend trả 404; người gọi coi đó là "không có chế độ demo". */
/** /demo/* luôn gọi bằng token Quản trị, kể cả khi đang đóng vai, để đổi thẳng sang vai khác. */
async function adminHeaders(): Promise<Record<string, string>> {
  const token = await getAdminAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function getDemoAccounts(): Promise<DemoAccount[]> {
  return (await apiClient.get<DemoAccount[]>('/demo/accounts', { headers: await adminHeaders() })).data;
}

export async function switchDemoAccount(email: string): Promise<DemoToken> {
  return (await apiClient.post<DemoToken>('/demo/switch', { email }, { headers: await adminHeaders() })).data;
}
