import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// 진짜 BroadcastChannel은 프로세스를 붙잡는다. api.js를 가져오기 전에 바꾼다
const channels = [];
globalThis.BroadcastChannel = class {
  constructor(name) { this.name = name; channels.push(this); }
  postMessage(message) { events.push(['post', this.name, message]); }
};

let events; // 저장, 알림, 이동이 일어난 순서
let calls;
let server;
const store = new Map();
globalThis.location = {
  reload: () => events.push(['reload']),
  replace: (url) => events.push(['replace', url]),
};
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => { store.set(k, String(v)); events.push(['set', k, String(v)]); },
    removeItem: (k) => { store.delete(k); events.push(['remove', k]); },
  },
});
globalThis.fetch = async (url, options) => {
  const call = { url, ...options, headers: new globalThis.Headers(options.headers) };
  calls.push(call);
  return server(call);
};

const { request, refresh, login, logout, wasLoggedIn, withQuery, isStale } = await import('./api.js');

const json = (status, body) => new globalThis.Response(JSON.stringify(body), { status });
const empty = () => new globalThis.Response(null, { status: 204 });
const html = (status) => new globalThis.Response('<html></html>', { status });
const isRefresh = (c) => c.url === '/api/auth/refresh';
const count = (url) => calls.filter((c) => c.url === url).length;
const happened = (name) => events.filter((e) => e[0] === name).length;

beforeEach(() => { events = []; calls = []; store.clear(); server = () => json(200, {}); });

/** 모듈의 액세스 토큰을 원하는 값으로 맞춘다 */
async function setToken(token) {
  server = () => json(200, { accessToken: token });
  await refresh();
  calls = [];
}
/** 'T2'만 받아 주는 서버. 갱신하면 T2를 준다 */
const expired = (call) => {
  if (isRefresh(call)) return json(200, { accessToken: 'T2' });
  return call.headers.get('authorization') === 'Bearer T2' ? json(200, { url: call.url }) : json(401, { message: '만료' });
};

// 이 테스트만 토큰이 없는 상태여야 하므로 맨 앞에 둔다
test('토큰이 없으면 Authorization을 보내지 않고, GET은 본문과 JSON 헤더가 없다', async () => {
  server = () => json(200, [1]);
  assert.deepEqual(await request('GET', '/api/schedules'), [1]);
  assert.equal(calls[0].url, '/api/schedules');
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].body, undefined);
  assert.equal(calls[0].headers.get('authorization'), null);
  assert.equal(calls[0].headers.get('content-type'), null);
});

test('204는 null이고, 변경은 본문이 없어도 {}와 JSON 헤더를 보낸다', async () => {
  for (const method of ['POST', 'PUT', 'DELETE']) {
    calls = [];
    server = empty;
    assert.equal(await request(method, '/api/schedules/1'), null);
    assert.equal(calls[0].method, method);
    assert.equal(calls[0].body, '{}');
    assert.equal(calls[0].headers.get('content-type'), 'application/json');
  }
  calls = [];
  await request('PUT', '/api/schedules/1/completion', { isCompleted: true });
  assert.deepEqual(JSON.parse(calls[0].body), { isCompleted: true });
});

test('인증 경로만 credentials include이고 Authorization이 없다', async () => {
  await setToken('T1');
  await request('GET', '/api/schedules');
  await request('POST', '/api/auth/signup', { loginId: 'a' });
  const [normal, auth] = calls;
  assert.equal(normal.headers.get('authorization'), 'Bearer T1');
  assert.notEqual(normal.credentials, 'include');
  assert.equal(auth.headers.get('authorization'), null);
  assert.equal(auth.credentials, 'include');
});

test('동시에 refresh를 불러도 요청은 하나이고, 끝난 뒤에는 다시 보낸다', async () => {
  server = () => json(200, { accessToken: 'T1' });
  await Promise.all([refresh(), refresh(), refresh()]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url, '/api/auth/refresh');
  assert.equal(calls[0].credentials, 'include');
  await refresh();
  assert.equal(calls.length, 2);
  assert.equal(store.size, 0, '토큰은 localStorage에 넣지 않는다(O-12)');
});

test('refresh의 401은 던지기만 하고 새로 불러오지 않는다', async () => {
  server = () => json(401, { message: '로그인 필요' });
  await assert.rejects(refresh(), { status: 401 });
  assert.equal(happened('reload'), 0);
});

test('401이면 한 번 갱신하고 같은 요청을 새 토큰으로 다시 보낸다', async () => {
  await setToken('T1');
  server = expired;
  assert.deepEqual(await request('PUT', '/api/categories/3', { name: '가' }), { url: '/api/categories/3' });
  assert.deepEqual(calls.map((c) => c.url), ['/api/categories/3', '/api/auth/refresh', '/api/categories/3']);
  assert.equal(calls[2].method, 'PUT');
  assert.equal(calls[2].body, calls[0].body);
  assert.equal(calls[2].headers.get('authorization'), 'Bearer T2');
  assert.equal(happened('reload'), 0);
  assert.equal(store.size, 0);
});

test('동시에 여러 401이 와도 갱신은 한 번이다', async () => {
  await setToken('T1');
  server = expired;
  const results = await Promise.all(['/api/a', '/api/b', '/api/c'].map((url) => request('GET', url)));
  assert.deepEqual(results.map((r) => r.url), ['/api/a', '/api/b', '/api/c']);
  assert.equal(count('/api/auth/refresh'), 1);
  assert.equal(calls.length, 7);
});

test('갱신이 끝난 뒤에 늦게 온 401은 갱신을 또 부르지 않는다', async () => {
  await setToken('T1');
  let release;
  server = (call) => {
    if (call.url === '/api/slow' && call.headers.get('authorization') === 'Bearer T1') {
      return new Promise((resolve) => { release = () => resolve(json(401, {})); });
    }
    return expired(call);
  };
  const slow = request('GET', '/api/slow');
  await request('GET', '/api/fast');
  release();
  assert.deepEqual(await slow, { url: '/api/slow' });
  assert.equal(count('/api/auth/refresh'), 1);
});

test('갱신도 401이면 페이지를 새로 불러온다', async () => {
  await setToken('T1');
  server = () => json(401, { message: '만료' });
  await assert.rejects(request('GET', '/api/schedules'), { status: 401 });
  assert.equal(happened('reload'), 1);
  assert.equal(count('/api/schedules'), 1);
});

test('갱신이 네트워크 오류나 5xx면 새로 불러오지 않고 그 오류를 던진다', async () => {
  const failures = [[() => { throw new TypeError('fetch failed'); }, 0], [() => json(500, {}), 500], [() => html(503), 503]];
  for (const [fail, status] of failures) {
    await setToken('T1');
    server = (call) => (isRefresh(call) ? fail() : json(401, {}));
    await assert.rejects(request('GET', '/api/schedules'), { status });
    assert.equal(count('/api/schedules'), 1);
  }
  assert.equal(happened('reload'), 0);
});

test('다시 보낸 요청도 401이면 오류이고 더 보내지 않는다', async () => {
  await setToken('T1');
  server = (call) => (isRefresh(call) ? json(200, { accessToken: 'T2' }) : json(401, { message: '거부' }));
  await assert.rejects(request('GET', '/api/schedules'), { status: 401, message: '거부' });
  assert.equal(count('/api/schedules'), 2);
  assert.equal(count('/api/auth/refresh'), 1);
});

test('실패는 status, message, fields를 가진 Error다', async () => {
  server = () => json(400, { message: '입력 확인', fields: { title: '필수입니다.' } });
  await assert.rejects(request('POST', '/api/schedules', {}), (error) => {
    assert.ok(error instanceof Error);
    assert.equal(error.status, 400);
    assert.equal(error.message, '입력 확인');
    assert.deepEqual(error.fields, { title: '필수입니다.' });
    return true;
  });
});

test('429의 본문이 HTML이어도 status는 429이고 message는 빈 문자열', async () => {
  server = () => html(429);
  await assert.rejects(request('POST', '/api/auth/login', {}), { status: 429, message: '', fields: undefined });
});

test('200인데 JSON이 아니면 status 0', async () => {
  server = () => html(200);
  await assert.rejects(request('GET', '/api/schedules'), { status: 0, message: '' });
});

test('네트워크 오류는 status 0이고 갱신하지 않는다', async () => {
  server = () => { throw new TypeError('fetch failed'); };
  await assert.rejects(request('GET', '/api/schedules'), { status: 0, message: '' });
  assert.equal(calls.length, 1);
});

test('login은 성공하면 표시를 남기고 알린 뒤 /로 이동한다', async () => {
  server = () => json(200, { accessToken: 'SECRET' });
  assert.equal(wasLoggedIn(), false);
  await login({ loginId: 'seoyeon', password: 'pw123456' });
  assert.equal(calls[0].url, '/api/auth/login');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].credentials, 'include');
  assert.deepEqual(JSON.parse(calls[0].body), { loginId: 'seoyeon', password: 'pw123456' });
  assert.deepEqual(events, [['set', 'loggedIn', '1'], ['post', 'mcalendar-auth', 'login'], ['replace', '/']]);
  assert.equal(wasLoggedIn(), true);
  assert.deepEqual([...store], [['loggedIn', '1']]);
});

test('login이 실패하면 아무것도 바꾸지 않는다', async () => {
  server = () => json(400, { fields: { password: '틀림' } });
  await assert.rejects(login({ loginId: 'a', password: 'b' }), { status: 400, fields: { password: '틀림' } });
  assert.deepEqual(events, []);
  assert.equal(wasLoggedIn(), false);
});

test('logout은 성공하면 표시를 지우고 알린 뒤 /login으로 이동한다', async () => {
  store.set('loggedIn', '1');
  server = empty;
  await logout();
  assert.equal(calls[0].url, '/api/auth/logout');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].credentials, 'include');
  assert.deepEqual(events, [['remove', 'loggedIn'], ['post', 'mcalendar-auth', 'logout'], ['replace', '/login']]);
  assert.equal(wasLoggedIn(), false);
});

test('logout이 실패하면 던지고 아무것도 바꾸지 않는다', async () => {
  for (const [fail, status] of [[() => json(500, {}), 500], [() => { throw new TypeError(); }, 0]]) {
    store.set('loggedIn', '1');
    server = fail;
    await assert.rejects(logout(), { status });
    assert.deepEqual(events, []);
    assert.equal(wasLoggedIn(), true);
  }
});

test('다른 탭의 로그인·로그아웃 알림을 받으면 새로 불러온다(O-06)', () => {
  const channel = channels.find((c) => c.name === 'mcalendar-auth');
  for (const data of ['login', 'logout']) channel.onmessage({ data });
  assert.equal(happened('reload'), 2);
});

test('withQuery는 배열의 키를 반복하고 빈 값은 뺀다', () => {
  assert.equal(withQuery('/api/x', { userIds: [1, 2], from: '' }), '/api/x?userIds=1&userIds=2');
  assert.equal(
    withQuery('/api/x', { from: '2027-01-10', categoryIds: [], sort: 'owner' }),
    '/api/x?from=2027-01-10&sort=owner',
  );
  assert.equal(withQuery('/api/x', { userIds: [], from: '' }), '/api/x');
  assert.equal(withQuery('/api/x', {}), '/api/x');
});

test('isStale은 404이거나 fields 없는 409', () => {
  assert.equal(isStale({ status: 404 }), true);
  assert.equal(isStale({ status: 409 }), true);
  assert.equal(isStale({ status: 409, fields: { name: '중복' } }), false);
  for (const status of [0, 400, 401, 403, 429, 500]) assert.equal(isStale({ status }), false, String(status));
});
