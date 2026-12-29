/** API base: relative in production (same host), absolute in local dev */
export const API_BASE =
  process.env.REACT_APP_API_URL ||
  (process.env.NODE_ENV === 'production' ? '/api' : 'http://localhost:5001/api');

export const APP_NAME = 'Surakhsa Core';
export const APP_TAGLINE = 'Smart Healthcare Emergency Monitoring System';
export const APP_TITLE = `${APP_NAME} - ${APP_TAGLINE}`;

export function getAuthHeaders(tokenKey = 'token') {
  const token = typeof window !== 'undefined' ? localStorage.getItem(tokenKey) : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function clearGuardianSession() {
  localStorage.removeItem('token');
  localStorage.removeItem('guardianId');
  localStorage.removeItem('guardianName');
}

export function clearAdminSession() {
  localStorage.removeItem('adminToken');
}

export async function apiRequest(path, { method = 'GET', body, tokenKey = 'token' } = {}) {
  const headers = { ...getAuthHeaders(tokenKey) };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  let json = null;
  try {
    json = await res.json();
  } catch (_) {
    json = null;
  }
  return { ok: res.ok, status: res.status, data: json };
}
