import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { SignJWT, decodeJwt, jwtVerify } from 'jose';
import { startApp, send, expect, snapshot, blockSignup, ERR, NOW } from './helper.js';

const DAY = 86_400_000;
const PASSWORD = 'pw-12345678';
const BAD_LOGIN = ERR.field('password', '로그인 식별자 또는 비밀번호가 맞지 않습니다.');
const nowSec = NOW.getTime() / 1000;

let app;
before(async () => { app = await startApp(); });
after(() => app.close());
beforeEach(() => app.setNow(NOW));

const person = (loginId, extra = {}) => ({ loginId, password: PASSWORD, name: '이서연', birthDate: '1997-05-10', ...extra });
const signup = (body, target = app) => send(target, 'POST', '/api/auth/signup', body);
const login = (loginId, password = PASSWORD, target = app) => send(target, 'POST', '/api/auth/login', { loginId, password });
const cookieHeader = (token) => (token === undefined ? {} : { Cookie: `refreshToken=${token}` });
const refresh = (token, target = app) => send(target, 'POST', '/api/auth/refresh', {}, cookieHeader(token));
const logout = (token) => send(app, 'POST', '/api/auth/logout', {}, cookieHeader(token));
const bearer = (token) => ({ Authorization: `Bearer ${token}` });

function setCookie(result) {
  const cookies = result.headers.getSetCookie();
  assert.equal(cookies.length, 1);
  const [pair, ...rest] = cookies[0].split('; ');
  assert.ok(pair.startsWith('refreshToken='));
  const attributes = Object.fromEntries(rest.map((a) => {
    const [name, ...value] = a.split('=');
    return [name.toLowerCase(), value.join('=')];
  }));
  return { value: pair.slice('refreshToken='.length), attributes };
}

async function session(loginId, target = app) {
  expect(await signup(person(loginId), target), 204, undefined);
  const result = await login(loginId, PASSWORD, target);
  assert.equal(result.status, 200);
  return { accessToken: result.body.accessToken, refreshToken: setCookie(result).value };
}

const userId = async (loginId) => (await app.db.query('SELECT id FROM users WHERE login_id = $1', [loginId]))[0]?.id;
const tokenCount = async (loginId) => (await app.db.query(
  'SELECT count(*)::int AS n FROM refresh_tokens WHERE user_id = $1', [await userId(loginId)]))[0].n;

test('가입하면 204이고 사용자와 기본 카테고리가 하나씩 생긴다', async () => {
  expect(await signup(person('join1')), 204, undefined);
  const rows = await app.db.query(
    'SELECT c.name, c.is_default FROM users u JOIN categories c ON c.owner_id = u.id WHERE u.login_id = $1', ['join1']);
  assert.deepEqual(rows, [{ name: '기본', isDefault: true }]);
});

test('기본 카테고리를 만들지 못하면 500이고 사용자도 남지 않는다', async (t) => {
  await blockSignup(t, app);
  expect(await signup(person('atomic1')), 500, ERR.internal);
  assert.equal(await userId('atomic1'), undefined);
});

test('가입 입력 오류는 400이고 저장하지 않는다', async () => {
  const before = await snapshot(app);
  const required = '필수 입력 항목입니다.';
  expect(await signup({}), 400, ERR.invalid({ loginId: required, password: required, name: required, birthDate: required }));
  const cases = [
    [{ password: '1234567' }, { password: '비밀번호는 8자 이상이어야 합니다.' }],
    [{ loginId: 'a b' }, { loginId: '로그인 식별자에는 공백을 쓸 수 없습니다.' }],
    [{ loginId: 'a'.repeat(51), name: '가'.repeat(51) },
      { loginId: '로그인 식별자는 50자까지 입력할 수 있습니다.', name: '이름은 50자까지 입력할 수 있습니다.' }],
    [{ name: '   ' }, { name: required }],
    [{ birthDate: '2027-01-13' }, { birthDate: '생년월일을 확인하세요.' }],
    [{ birthDate: '1997-02-30' }, { birthDate: '형식이 올바르지 않습니다.' }],
  ];
  for (const [change, fields] of cases) expect(await signup(person('bad1', change)), 400, ERR.invalid(fields));
  assert.deepEqual(await snapshot(app), before);
});

test('가입 경계값: 8자 비밀번호, 50자 식별자와 이름, 어제 생년월일', async () => {
  expect(await signup(person('b'.repeat(50), { password: '12345678', name: '가'.repeat(50), birthDate: '2027-01-12' })), 204, undefined);
});

test('중복 식별자는 409, 대소문자가 다르면 다른 계정이다', async () => {
  expect(await signup(person('Kim', { password: 'upper-password' })), 204, undefined);
  expect(await signup(person('kim', { password: 'lower-password' })), 204, undefined);
  const before = await snapshot(app);
  expect(await signup(person('Kim')), 409, ERR.field('loginId', '이미 사용 중인 로그인 식별자입니다.'));
  assert.deepEqual(await snapshot(app), before);
  expect(await login('kim', 'upper-password'), 400, BAD_LOGIN);
  assert.equal((await login('Kim', 'upper-password')).status, 200);
});

test('같은 식별자 가입 두 개를 동시에 보내면 204 하나, 409 하나다', async () => {
  const results = await app.race('users', [() => signup(person('twin')), () => signup(person('twin'))]);
  assert.deepEqual(results.map((r) => r.status).sort(), [204, 409]);
  expect(results.find((r) => r.status === 409), 409, ERR.field('loginId', '이미 사용 중인 로그인 식별자입니다.'));
  const [{ n }] = await app.db.query("SELECT count(*)::int AS n FROM users WHERE login_id = 'twin'");
  assert.equal(n, 1);
});

test('없는 식별자와 틀린 비밀번호는 응답이 같고 걸리는 시간도 비슷하다', async () => {
  expect(await signup(person('timing')), 204, undefined);
  const median = async (loginId) => {
    const times = [];
    for (let i = 0; i < 3; i += 1) {
      const start = performance.now();
      expect(await login(loginId, 'wrong-password'), 400, BAD_LOGIN);
      times.push(performance.now() - start);
    }
    return times.sort((a, b) => a - b)[1];
  };
  const wrong = await median('timing');
  const unknown = await median('nobody');
  assert.ok(unknown > wrong / 2, `없는 식별자 ${unknown}ms, 틀린 비밀번호 ${wrong}ms`);
  assert.equal(await tokenCount('timing'), 0);
});

test('로그인 입력: 필수, 공백 식별자, NUL 문자', async () => {
  const required = '필수 입력 항목입니다.';
  expect(await send(app, 'POST', '/api/auth/login', {}), 400, ERR.invalid({ loginId: required, password: required }));
  expect(await login('a b', 'x'), 400, BAD_LOGIN);
  expect(await login('a\0b', 'x'), 400, ERR.invalid({ loginId: '형식이 올바르지 않습니다.' }));
});

test('비밀번호와 리프레시 토큰의 원문은 DB에 없다', async () => {
  const { refreshToken } = await session('hash1');
  expect(await signup(person('hash2')), 204, undefined);
  const hashes = (await app.db.query(
    "SELECT password_hash FROM users WHERE login_id IN ('hash1', 'hash2')")).map((r) => r.passwordHash);
  assert.equal(new Set(hashes).size, 2);
  for (const hash of hashes) assert.ok(!hash.includes(PASSWORD) && !hash.includes(Buffer.from(PASSWORD).toString('base64')));
  const [row] = await app.db.query('SELECT token_hash FROM refresh_tokens WHERE user_id = $1', [await userId('hash1')]);
  assert.equal(row.tokenHash.length, 32);
  assert.deepEqual(row.tokenHash, createHash('sha256').update(refreshToken).digest());
});

test('액세스 토큰이 없거나 유효하지 않으면 401이고 아무것도 바뀌지 않는다', async () => {
  const user = await app.addUser('tok1', '토큰', '2000-01-01');
  const jwk = JSON.parse(process.env.JWT_PRIVATE_JWK);
  const key = createPrivateKey({ key: jwk, format: 'jwk' });
  const otherKey = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  const publicPem = createPublicKey(key).export({ type: 'spki', format: 'pem' });
  const claims = (change = {}) => {
    const all = { iss: process.env.JWT_ISSUER, aud: 'mcalendar-api', sub: String(user.id), iat: nowSec - 600, exp: nowSec + 1, ...change };
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined));
  };
  const sign = (change, signKey = key, alg = 'ES256') =>
    new SignJWT(claims(change)).setProtectedHeader({ alg, kid: jwk.kid }).sign(signKey);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

  // 대조군: 같은 방법으로 만든 올바른 토큰은 통과한다
  const good = await sign({});
  assert.equal((await app.fetch('/api/categories', { headers: bearer(good) })).status, 200);

  const bad = {
    없음: {},
    'Bearer 아님': { Authorization: `Basic ${good}` },
    '접두어 없음': { Authorization: good },
    '깨진 값': bearer('abc.def.ghi'),
    '만료 정각': bearer(await sign({ exp: nowSec })),
    '다른 키': bearer(await sign({}, otherKey)),
    '다른 iss': bearer(await sign({ iss: 'http://evil.test' })),
    '다른 aud': bearer(await sign({ aud: 'other' })),
    'aud 없음': bearer(await sign({ aud: undefined })),
    'iss 없음': bearer(await sign({ iss: undefined })),
    'exp 없음': bearer(await sign({ exp: undefined })),
    'alg none': bearer(`${b64({ alg: 'none' })}.${b64(claims())}.`),
    '공개키 HS256': bearer(await sign({}, Buffer.from(publicPem), 'HS256')),
    '쿠키만': { Cookie: `refreshToken=${(await session('tok2')).refreshToken}` },
  };
  const before = await snapshot(app);
  for (const [name, headers] of Object.entries(bad)) {
    const read = await app.fetch('/api/categories', { headers });
    assert.deepEqual([name, read.status, read.body], [name, 401, ERR.unauthorized]);
    const write = await send(app, 'POST', '/api/categories', { name: '침입' }, headers);
    assert.deepEqual([name, write.status, write.body], [name, 401, ERR.unauthorized]);
  }
  assert.deepEqual(await snapshot(app), before);
});

test('토큰에는 다섯 항목만 있고 공개키로 검증되며 내 정보를 준다', async () => {
  const { accessToken } = await session('claims');
  const claims = decodeJwt(accessToken);
  assert.deepEqual(Object.keys(claims).sort(), ['aud', 'exp', 'iat', 'iss', 'sub']);
  const id = await userId('claims');
  assert.equal(claims.sub, String(id));
  assert.equal(claims.aud, 'mcalendar-api');
  assert.equal(claims.iss, process.env.JWT_ISSUER);
  assert.equal(claims.iat, nowSec);
  assert.equal(claims.exp - claims.iat, 600);
  const publicKey = createPublicKey(createPrivateKey({ key: JSON.parse(process.env.JWT_PRIVATE_JWK), format: 'jwk' }));
  await jwtVerify(accessToken, publicKey, { algorithms: ['ES256'], currentDate: NOW });
  expect(await app.fetch('/api/users/me', { headers: bearer(accessToken) }), 200, { id, displayName: '이서연(나)' });
});

test('사용자가 없는 토큰의 내 정보 조회는 401이다', async () => {
  const user = await app.addUser('ghost', '유령', '2000-01-01');
  await app.db.query('DELETE FROM categories WHERE owner_id = $1', [user.id]);
  await app.db.query('DELETE FROM users WHERE id = $1', [user.id]);
  expect(await user.api('GET', '/api/users/me'), 401, ERR.unauthorized);
});

test('갱신: 없거나 모르는 값이나 로그아웃한 토큰은 401이다', async () => {
  const { refreshToken } = await session('refresh1');
  expect(await refresh(undefined), 401, ERR.unauthorized);
  expect(await refresh('A'.repeat(43)), 401, ERR.unauthorized);
  expect(await logout(refreshToken), 204, undefined);
  expect(await refresh(refreshToken), 401, ERR.unauthorized);
});

test('갱신은 만료 1ms 전까지 되고 만료를 늘리지 않는다', async () => {
  const { refreshToken } = await session('refresh2');
  const expiry = async () => (await app.db.query(
    'SELECT expires_at FROM refresh_tokens WHERE user_id = $1', [await userId('refresh2')]))[0].expiresAt.getTime();
  assert.equal(await expiry(), NOW.getTime() + 7 * DAY);
  app.setNow(new Date(NOW.getTime() + 7 * DAY - 1));
  const result = await refresh(refreshToken);
  assert.equal(result.status, 200);
  assert.deepEqual(Object.keys(result.body), ['accessToken']);
  assert.deepEqual(result.headers.getSetCookie(), []);
  assert.equal(await expiry(), NOW.getTime() + 7 * DAY);
  app.setNow(new Date(NOW.getTime() + 7 * DAY));
  expect(await refresh(refreshToken), 401, ERR.unauthorized);
});

test('유효 기간 설정이 토큰, DB, 쿠키에 적용된다', async (t) => {
  const other = await startApp({ env: { ACCESS_TOKEN_TTL_MINUTES: '30', REFRESH_TOKEN_TTL_DAYS: '1' } });
  t.after(() => other.close());
  expect(await signup(person('ttl'), other), 204, undefined);
  const result = await login('ttl', PASSWORD, other);
  const cookie = setCookie(result);
  const expires = NOW.getTime() + DAY;
  assert.equal(decodeJwt(result.body.accessToken).exp, nowSec + 1800);
  assert.equal(Date.parse(cookie.attributes.expires), expires);
  const [row] = await app.db.query('SELECT expires_at FROM refresh_tokens WHERE user_id = $1', [await userId('ttl')]);
  assert.equal(row.expiresAt.getTime(), expires);
  other.setNow(new Date(expires - 300_000));
  const renewed = await refresh(cookie.value, other);
  assert.equal(decodeJwt(renewed.body.accessToken).exp, expires / 1000);
});

test('로그인하면 그 사용자의 만료 토큰만 지우고, 로그아웃은 그 토큰만 지운다', async () => {
  await session('clean1');
  await session('clean2');
  app.setNow(new Date(NOW.getTime() + 8 * DAY));
  const first = setCookie(await login('clean1')).value;
  assert.equal(await tokenCount('clean1'), 1);
  assert.equal(await tokenCount('clean2'), 1);
  const second = setCookie(await login('clean1')).value;
  assert.equal(await tokenCount('clean1'), 2);
  expect(await logout(first), 204, undefined);
  assert.equal(await tokenCount('clean1'), 1);
  assert.equal((await refresh(second)).status, 200);
});

test('쿠키 속성. 운영에서만 Secure이고 로그아웃은 빈 값과 지난 시각이다', async (t) => {
  const production = await startApp({ env: { NODE_ENV: 'production' } });
  t.after(() => production.close());
  expect(await signup(person('cookie')), 204, undefined);
  for (const [target, secure] of [[app, []], [production, ['secure']]]) {
    const result = await login('cookie', PASSWORD, target);
    assert.deepEqual(Object.keys(result.body), ['accessToken']);
    const { value, attributes } = setCookie(result);
    assert.match(value, /^[A-Za-z0-9_-]{43}$/);
    const names = ['expires', 'httponly', 'path', 'samesite', ...secure].sort();
    assert.deepEqual(Object.keys(attributes).sort(), names);
    assert.equal(attributes.path, '/api/auth');
    assert.equal(attributes.samesite, 'Lax');
    assert.equal(Date.parse(attributes.expires), NOW.getTime() + 7 * DAY);

    const out = await send(target, 'POST', '/api/auth/logout', {}, cookieHeader(value));
    expect(out, 204, undefined);
    const cleared = setCookie(out);
    assert.equal(cleared.value, '');
    assert.deepEqual(Object.keys(cleared.attributes).sort(), names);
    assert.equal(cleared.attributes.path, '/api/auth');
    assert.ok(Date.parse(cleared.attributes.expires) < NOW.getTime());
  }
  expect(await logout(undefined), 204, undefined);
  expect(await logout('unknown'), 204, undefined);
});

test('로그에 비밀값이 없고 계정 업무 로그가 남는다', async (t) => {
  const secret = 'pw-비밀-7f3a-password';
  app.logs.length = 0;
  expect(await signup(person('logs', { password: secret })), 204, undefined);
  const result = await login('logs', secret);
  const accessToken = result.body.accessToken;
  const refreshToken = setCookie(result).value;
  expect(await login('logs', `${secret}-틀림`), 400, BAD_LOGIN);
  expect(await signup(person('logs', { password: secret })), 409, ERR.field('loginId', '이미 사용 중인 로그인 식별자입니다.'));
  assert.equal((await refresh(refreshToken)).status, 200);
  expect(await send(app, 'POST', '/api/categories', '{"name": "비밀-7f3a-본문', bearer(accessToken)), 400, ERR.invalid());
  expect(await send(app, 'POST', '/api/categories', '{"name": "비밀-7f3a-본문2'), 401, ERR.unauthorized);
  expect(await send(app, 'POST', '/api/auth/login', '{"password": "비밀-7f3a-본문3'), 400, ERR.invalid());
  expect(await app.fetch('/api/nope', { headers: bearer(accessToken) }), 404, ERR.notFound);
  expect(await logout(refreshToken), 204, undefined);
  // 실패한 행 전체가 pg 오류의 detail에 들어가므로 이름이 있는 users에서 실패시킨다
  const unblock = () => app.db.query('ALTER TABLE users DROP CONSTRAINT IF EXISTS test_block');
  await unblock();
  t.after(unblock);
  await app.db.query("ALTER TABLE users ADD CONSTRAINT test_block CHECK (login_id <> 'logs500') NOT VALID");
  expect(await signup(person('logs500', { name: '비밀-7f3a-이름', password: secret })), 500, ERR.internal);

  const text = app.logs.join('\n');
  for (const value of ['비밀-7f3a', secret, accessToken, refreshToken]) assert.ok(!text.includes(value), `로그에 남음: ${value}`);
  const id = await userId('logs');
  for (const line of [`[account] 가입 userId=${id}`, `[account] 로그인 userId=${id}`, `[account] 토큰 갱신 userId=${id}`,
    `[account] 로그아웃 userId=${id}`, '[http] 거부 status=409 method=POST path=/api/auth/signup', '[http] 오류 status=500']) {
    assert.ok(text.includes(line), `로그에 없음: ${line}`);
  }
  app.logs.length = 0;
  expect(await logout(refreshToken), 204, undefined);
  assert.ok(!app.logs.join('\n').includes('[account] 로그아웃'));
});

test('S-01 가입하고 첫 일정을 등록한다', async () => {
  const { accessToken, refreshToken } = await session('newbie');
  const headers = bearer(accessToken);
  expect(await send(app, 'POST', '/api/categories', { name: '업무' }, headers), 204, undefined);
  const categories = (await app.fetch('/api/categories', { headers })).body;
  assert.deepEqual(categories.map((c) => c.name), ['기본', '업무']);
  const schedule = (title, startDate, endDate, extra = {}) => send(app, 'POST', '/api/schedules',
    { title, startDate, endDate, startTime: null, endTime: null, repeatType: 'none', repeatUntil: null, ...extra }, headers);
  expect(await schedule('워크숍', '2027-01-20', '2027-01-21', { categoryId: categories[1].id }), 204, undefined);
  expect(await schedule('장보기', '2027-01-22', '2027-01-22'), 204, undefined);
  const list = (await app.fetch('/api/schedules', { headers })).body;
  assert.deepEqual(list.map((s) => [s.title, s.categoryName, s.startDate, s.lastEndDate]), [
    ['워크숍', '업무', '2027-01-20', '2027-01-21'], ['장보기', '기본', '2027-01-22', '2027-01-22']]);
  const days = (await app.fetch('/api/occurrences?from=2027-01-01&to=2027-01-31', { headers })).body;
  assert.deepEqual(days.map((o) => [o.title, o.startDate, o.endDate, o.categoryName]), [
    ['워크숍', '2027-01-20', '2027-01-21', '업무'], ['장보기', '2027-01-22', '2027-01-22', '기본']]);
  expect(await logout(refreshToken), 204, undefined);
  expect(await refresh(refreshToken), 401, ERR.unauthorized);
  expect(await app.fetch('/api/schedules'), 401, ERR.unauthorized);
});
