import { t } from './i18n.js';
import { log } from './log.js';

// Node에는 env가 없다
const BASE_URL = import.meta.env?.VITE_API_BASE_URL ?? '';
const channel = new BroadcastChannel('mcalendar-auth');
channel.onmessage = () => location.reload(); // 다른 탭의 로그인·로그아웃(O-06)
let accessToken;
let refreshing;

async function send(method, path, body) {
  const isAuth = path.startsWith('/api/auth/');
  const headers = {};
  if (method !== 'GET') headers['Content-Type'] = 'application/json';
  if (accessToken && !isAuth) headers.Authorization = `Bearer ${accessToken}`;
  let response;
  let data;
  try {
    response = await fetch(BASE_URL + path, {
      method,
      headers,
      body: method === 'GET' ? undefined : JSON.stringify(body),
      credentials: isAuth ? 'include' : 'same-origin',
    });
    data = response.status === 204 ? null : await response.json();
  } catch {
    // 네트워크 오류이거나 JSON이 아님. 아래에서 상태 코드로 처리한다
  }
  if (response?.ok && data !== undefined) {
    if (method !== 'GET') log('변경', method, path);
    return data;
  }
  const status = response && !response.ok ? response.status : 0;
  log('API 실패', method, path.split('?')[0], status);
  // 서버는 한국어로만 답한다
  const fields = data?.fields && Object.fromEntries(Object.entries(data.fields).map(([name, text]) => [name, t(text)]));
  throw Object.assign(new Error(t(data?.message ?? '')), { status, fields });
}

export function refresh() {
  refreshing ??= send('POST', '/api/auth/refresh', {})
    .then((data) => { accessToken = data.accessToken; })
    .finally(() => { refreshing = undefined; });
  return refreshing;
}

export async function request(method, path, body = {}) {
  const used = accessToken;
  try {
    return await send(method, path, body);
  } catch (error) {
    if (error.status !== 401) throw error;
  }
  // 늦게 온 401이 갱신을 또 부르지 않게 한다
  if (accessToken === used) {
    try {
      await refresh();
    } catch (error) {
      if (error.status === 401) location.reload();
      throw error;
    }
  }
  return send(method, path, body);
}

export async function login({ loginId, password }) {
  await request('POST', '/api/auth/login', { loginId, password });
  localStorage.setItem('loggedIn', '1');
  channel.postMessage('login');
  // 새로 불러와야 이전 사용자의 메모리가 남지 않는다
  location.replace('/');
}

export async function logout() {
  await request('POST', '/api/auth/logout');
  localStorage.removeItem('loggedIn');
  channel.postMessage('logout');
  location.replace('/login');
}

// 토큰이 아니라 "다시 로그인하세요."를 보일지 정하는 표시다
export const wasLoggedIn = () => localStorage.getItem('loggedIn') === '1';

export function withQuery(path, query) {
  const params = new URLSearchParams(Object.entries(query).flatMap(
    ([key, value]) => [value].flat().filter((v) => v !== '').map((v) => [key, v]),
  ));
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

export const isStale = (error) => error.status === 404 || (error.status === 409 && !error.fields);
