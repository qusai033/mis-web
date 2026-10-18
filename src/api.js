// API client. In mock mode, routes to an in-memory backend that follows contract v1.
// In live mode, attaches the Cognito ID token (carries cognito:groups) to every request.
import { fetchAuthSession } from 'aws-amplify/auth';
import { mockApi } from './mock/mockApi';

const BASE = import.meta.env.VITE_API_BASE;
export const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true';

if (!USE_MOCK && BASE && !BASE.startsWith('https://')) {
  throw new Error('VITE_API_BASE must use https://');
}

export async function api(path, opts = {}) {
  if (USE_MOCK) return mockApi(path, opts);
  const { method = 'GET', body } = opts;
  const session = await fetchAuthSession();
  const token = session.tokens?.idToken?.toString();
  if (!token) throw new Error('You are signed out. Please log in again.');
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Network error: the server could not be reached.');
  }
  if (res.status === 204) return {};
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
