import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { startApp, send, expect, snapshot, blockSignup, ERR } from './helper.js';

const ORIGIN = process.env.CORS_ORIGIN;
let app; let user; let categoryId; let auth;
before(async () => {
  app = await startApp();
  user = await app.addUser('http1', '이서연', '1997-05-10');
  categoryId = await app.addCategory(user, '업무');
  auth = { Authorization: `Bearer ${user.accessToken}` };
});
after(() => app.close());

const cors = (headers) => [...headers.keys()].filter((k) => k.startsWith('access-control-'));
const list = (value) => value.split(',').map((v) => v.trim().toLowerCase()).sort();
const signup = (body, headers) => send(app, 'POST', '/api/auth/signup', body, headers);
const person = { loginId: 'http500', password: 'pw-12345678', name: '이서연', birthDate: '1997-05-10' };

function preflight(origin, path = '/api/categories/1') {
  return app.fetch(path, {
    method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'DELETE', 'Access-Control-Request-Headers': 'content-type,authorization' },
  });
}

test('허용 출처의 사전 요청은 204와 허용 메서드, 헤더를 준다', async () => {
  for (const path of ['/api/categories/1', '/api/auth/login']) {
    const { status, headers } = await preflight(ORIGIN, path);
    assert.equal(status, 204);
    assert.equal(headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal(headers.get('access-control-allow-credentials'), 'true');
    assert.deepEqual(list(headers.get('access-control-allow-methods')), ['delete', 'get', 'post', 'put']);
    assert.deepEqual(list(headers.get('access-control-allow-headers')), ['authorization', 'content-type']);
  }
});

test('허용 출처의 응답에는 성공과 401, 415, 500 모두 CORS 헤더와 no-store가 있다', async (t) => {
  await blockSignup(t, app);
  const results = [
    [200, await app.fetch('/api/categories', { headers: { ...auth, Origin: ORIGIN } })],
    [401, await app.fetch('/api/categories', { headers: { Origin: ORIGIN } })],
    [415, await app.fetch('/api/categories', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'text/plain' }, body: 'x' })],
    [500, await signup(person, { Origin: ORIGIN })],
  ];
  for (const [status, result] of results) {
    assert.equal(result.status, status);
    assert.equal(result.headers.get('access-control-allow-origin'), ORIGIN);
    assert.equal(result.headers.get('access-control-allow-credentials'), 'true');
    assert.equal(result.headers.get('cache-control'), 'no-store');
    assert.match(result.headers.get('vary') ?? '', /Origin/i);
  }
});

test('다른 출처, 끝에 /가 붙은 출처, null에는 CORS 헤더가 없다', async () => {
  for (const origin of ['http://evil.test', `${ORIGIN}/`, 'null']) {
    assert.deepEqual(cors((await preflight(origin)).headers), [], origin);
    const result = await app.fetch('/api/categories', { headers: { ...auth, Origin: origin } });
    assert.deepEqual(cors(result.headers), [], origin);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  }
});

/** fetch가 붙이는 Content-Length 없이 보낸다 */
function raw(method, path, headers) {
  return new Promise((resolve, reject) => {
    const request = http.request({ port: app.port, method, path, headers }, (response) => {
      let text = '';
      response.setEncoding('utf8').on('data', (chunk) => { text += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: text ? JSON.parse(text) : undefined }));
    });
    request.on('error', reject).end();
  });
}

test('JSON 본문이 없는 변경은 415이고 아무것도 바뀌지 않는다', async () => {
  const before = await snapshot(app);
  const post = (headers, body) => app.fetch('/api/categories', { method: 'POST', headers: { ...auth, ...headers }, body });
  const results = {
    'text/plain': await post({ 'Content-Type': 'text/plain' }, '{"name":"침입"}'),
    '폼': await post({ 'Content-Type': 'application/x-www-form-urlencoded' }, 'name=침입'),
    '본문 없음': await post({}),
    '길이 0': await post({ 'Content-Type': 'application/json' }, ''),
    // fetch는 빈 스트림을 Content-Length: 0으로 보내 이 경우를 만들지 못한다
    'chunked 길이 0': await raw('POST', '/api/categories', { ...auth, 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' }),
    '지원하지 않는 문자셋': await post({ 'Content-Type': 'application/json; charset=latin1' }, '{"name":"침입"}'),
    '지원하지 않는 압축': await post({ 'Content-Type': 'application/json', 'Content-Encoding': 'compress' }, '{"name":"침입"}'),
    'DELETE 본문 전혀 없음': await raw('DELETE', `/api/categories/${categoryId}`, auth),
    'DELETE text/plain': await app.fetch(`/api/categories/${categoryId}`, { method: 'DELETE', headers: { ...auth, 'Content-Type': 'text/plain' }, body: '{}' }),
    'PUT 본문 없음': await app.fetch(`/api/categories/${categoryId}`, { method: 'PUT', headers: auth }),
    '로그아웃': await app.fetch('/api/auth/logout', { method: 'POST' }),
    '갱신': await app.fetch('/api/auth/refresh', { method: 'POST' }),
  };
  for (const [name, result] of Object.entries(results)) {
    assert.deepEqual([name, result.status, result.body], [name, 415, ERR.media]);
  }
  assert.deepEqual(await snapshot(app), before);
});

test('JSON 객체가 아니거나 너무 큰 본문은 fields 없는 400이다', async () => {
  const before = await snapshot(app);
  const bodies = ['{"name":', 'null', '1', '"문자"', '[]', '[{"name":"a"}]', JSON.stringify({ name: 'a', pad: 'x'.repeat(110_000) })];
  for (const body of bodies) {
    const result = await send(app, 'POST', '/api/categories', body, auth);
    assert.deepEqual([body.slice(0, 20), result.status, result.body], [body.slice(0, 20), 400, ERR.invalid()]);
  }
  assert.deepEqual(await snapshot(app), before);
  expect(await send(app, 'POST', '/api/categories', { name: '대조' }, { ...auth, 'Content-Type': 'application/json; charset=utf-8' }), 204, undefined);
});

test('상태 확인은 로그인 없이 DB 연결 상태를 알려 준다', async (t) => {
  expect(await app.fetch('/api/health'), 200, { status: 'ok', databases: { postgresql: 'ok' } });

  // 접속은 받지만 응답하지 않는 DB
  const sockets = [];
  const silent = net.createServer((socket) => sockets.push(socket)).listen(0);
  t.after(() => { sockets.forEach((socket) => socket.destroy()); silent.close(); });
  for (const port of [1, silent.address().port]) {
    const broken = await startApp({ env: { DATABASE_URL: `postgres://u:p@localhost:${port}/none_test` } });
    t.after(() => broken.close());
    expect(await broken.fetch('/api/health'), 503, { status: 'error', databases: { postgresql: 'error' } });
  }
});

test('Swagger UI는 개발 환경에서만 열린다', async (t) => {
  const production = await startApp({ env: { NODE_ENV: 'production' } });
  t.after(() => production.close());
  // 화면, 설정, 명세, swagger-ui-dist의 파일
  for (const [path, text] of [['/api-docs', 'swagger-ui'], ['/api-docs/swagger-initializer.js', '/api-docs/swagger.yaml'],
    ['/api-docs/swagger.yaml', 'openapi: 3.0.3'], ['/api-docs/swagger-ui-bundle.js', 'SwaggerUIBundle']]) {
    const { status, body } = await app.fetch(path);
    assert.deepEqual([path, status, String(body).includes(text)], [path, 200, true]);
    expect(await production.fetch(path), 404, ERR.notFound);
  }
});

test('Swagger UI는 본문 없는 변경 요청에만 {}를 넣는다', async () => {
  const { body } = await app.fetch('/api-docs/swagger-initializer.js');
  let options;
  new Function('window', 'SwaggerUIBundle', body)({}, (value) => { options = value; });
  const send = (request) => options.requestInterceptor({ headers: {}, ...request });
  const json = { 'Content-Type': 'application/json' };
  assert.deepEqual(send({ url: '/api-docs/swagger.yaml' }), { url: '/api-docs/swagger.yaml', headers: {} });
  assert.deepEqual(send({ method: 'GET' }), { method: 'GET', headers: {} });
  assert.deepEqual(send({ method: 'DELETE' }), { method: 'DELETE', headers: json, body: '{}' });
  assert.deepEqual(send({ method: 'POST', body: '{"a":1}' }), { method: 'POST', headers: {}, body: '{"a":1}' });
});

test('500 응답에는 내부 내용이 없다', async (t) => {
  await blockSignup(t, app);
  expect(await signup(person), 500, ERR.internal);
});

test('오류가 겹치면 415, 401, 400, 404 순이다', async () => {
  expect(await send(app, 'POST', '/api/categories', 'x', { 'Content-Type': 'text/plain' }), 415, ERR.media);
  expect(await send(app, 'POST', '/api/categories', '{"name":'), 401, ERR.unauthorized);
  const result = await user.api('PUT', '/api/schedules/999999', {});
  assert.equal(result.status, 400);
  assert.ok(result.body.fields);
});

test('알 수 없는 경로는 토큰 없는 /api면 401, 그 밖에는 404다', async () => {
  expect(await app.fetch('/api/nope'), 401, ERR.unauthorized);
  expect(await user.api('GET', '/api/nope'), 404, ERR.notFound);
  expect(await user.api('PATCH', '/api/categories'), 404, ERR.notFound);
  expect(await app.fetch('/nope'), 404, ERR.notFound);
  expect(await send(app, 'POST', '/api/auth/nope'), 401, ERR.unauthorized);
});

test('경로의 잘못되거나 범위를 벗어난 ID는 404다', async () => {
  const start = { startDate: '2027-01-15', startTime: null };
  const schedule = {
    title: 'x', startDate: '2027-01-15', endDate: '2027-01-15', startTime: null, endTime: null,
    repeatType: 'none', repeatUntil: null, categoryId: user.defaultCategoryId, isCompleted: false,
  };
  const calls = [
    ['PUT', '/api/categories/:id', { name: '새이름' }],
    ['DELETE', '/api/categories/:id'],
    ['GET', '/api/schedules/:id'],
    ['PUT', '/api/schedules/:id', schedule],
    ['DELETE', '/api/schedules/:id'],
    ['PUT', '/api/schedules/:id/completion', { isCompleted: true }],
    ['POST', '/api/schedules/:id/move', { occurrenceStart: start, newStart: start, firstStart: start }],
    ['POST', '/api/shares/:id/cancel'],
    ['POST', '/api/shares/:id/approve', { categoryIds: [categoryId] }],
    ['POST', '/api/shares/:id/reject'],
    ['PUT', '/api/shares/:id/categories', { categoryIds: [categoryId] }],
    ['POST', '/api/shares/:id/stop'],
    ['POST', '/api/shares/:id/unsubscribe'],
  ];
  const before = await snapshot(app);
  for (const id of ['abc', '0', '-1', '1.5', '2147483647', '2147483648', '99999999999999999999', '%zz']) {
    for (const [method, path, body] of calls) {
      const result = await user.api(method, path.replace(':id', id), body);
      assert.deepEqual([method, path, id, result.status, result.body], [method, path, id, 404, ERR.notFound]);
    }
  }
  assert.deepEqual(await snapshot(app), before);
});

test('로그인이 필요한 모든 API는 토큰 없이 401, 모든 변경 API는 JSON이 아니면 415다', async () => {
  const reads = ['/api/users/me', '/api/categories', '/api/schedules', '/api/schedules/1',
    '/api/occurrences?from=2027-01-01&to=2027-01-31', '/api/filter-options', '/api/shares'];
  const changes = [
    'POST /api/categories', 'PUT /api/categories/1', 'DELETE /api/categories/1',
    'POST /api/schedules', 'PUT /api/schedules/1', 'DELETE /api/schedules/1',
    'PUT /api/schedules/1/completion', 'POST /api/schedules/1/move',
    'POST /api/shares', 'POST /api/shares/1/cancel', 'POST /api/shares/1/approve', 'POST /api/shares/1/reject',
    'PUT /api/shares/1/categories', 'POST /api/shares/1/stop', 'POST /api/shares/1/unsubscribe',
  ].map((c) => c.split(' '));
  const open = ['signup', 'login', 'refresh', 'logout'].map((name) => ['POST', `/api/auth/${name}`]);
  const before = await snapshot(app);
  for (const path of reads) {
    const result = await app.fetch(path);
    assert.deepEqual([path, result.status, result.body], [path, 401, ERR.unauthorized]);
  }
  for (const [method, path] of changes) {
    const result = await send(app, method, path, {});
    assert.deepEqual([method, path, result.status, result.body], [method, path, 401, ERR.unauthorized]);
  }
  for (const [method, path] of [...changes, ...open]) {
    const result = await app.fetch(path, { method, headers: { ...auth, 'Content-Type': 'text/plain' }, body: '{}' });
    assert.deepEqual([method, path, result.status, result.body], [method, path, 415, ERR.media]);
  }
  assert.deepEqual(await snapshot(app), before);
});
