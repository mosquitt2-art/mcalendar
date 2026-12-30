import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));

function start(t, overrides) {
  const env = { ...process.env, ...overrides };
  for (const [name, value] of Object.entries(env)) if (value === undefined) delete env[name];
  const child = spawn(process.execPath, ['src/main.js'], { cwd, env, timeout: 20000 });
  const out = { stdout: '', stderr: '' };
  child.stdout.setEncoding('utf8').on('data', (chunk) => { out.stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', (chunk) => { out.stderr += chunk; });
  const closed = once(child, 'close').then(([code]) => code);
  t.after(async () => { child.kill(); await closed; });
  return { child, out, closed };
}

async function occupy() {
  const server = net.createServer().listen(0);
  await once(server, 'listening');
  return { server, port: server.address().port };
}
async function freePort() {
  const { server, port } = await occupy();
  server.close();
  await once(server, 'close');
  return port;
}

test('서버가 뜨고 PostgreSQL 17에 연결되며 없는 주소는 404, 토큰 없는 API는 401이다', async (t) => {
  const port = await freePort();
  const { child, out, closed } = start(t, { PORT: String(port) });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', () => { if (out.stdout.includes('[server] 시작')) resolve(); });
    closed.then((code) => reject(new Error(`서버가 끝남 code=${code} ${out.stderr}`)));
  });
  assert.match(out.stdout, /\[db\] 연결됨 version=17/);
  assert.ok(out.stdout.includes(`[server] 시작 port=${port} env=development`));
  assert.equal((await fetch(`http://localhost:${port}/`)).status, 404);
  assert.equal((await fetch(`http://localhost:${port}/api/schedules`)).status, 401);
});

async function failsToStart(t, overrides) {
  const { out, closed } = start(t, overrides);
  assert.equal(await closed, 1);
  assert.match(out.stderr, /\[server\] 시작 실패: \S/);
  assert.ok(!out.stdout.includes('[server] 시작 port'));
  return out;
}

test('환경 변수가 없으면 이름을 출력하고 종료 코드 1이다', async (t) => {
  const out = await failsToStart(t, { PORT: String(await freePort()), JWT_ISSUER: undefined });
  assert.ok(out.stderr.includes('JWT_ISSUER'));
});

test('유효 기간이 1 미만이면 시작하지 않는다', async (t) => {
  const out = await failsToStart(t, { PORT: String(await freePort()), REFRESH_TOKEN_TTL_DAYS: '0' });
  assert.ok(out.stderr.includes('REFRESH_TOKEN_TTL_DAYS'));
});

test('액세스 토큰이 리프레시 토큰보다 짧지 않으면 시작하지 않는다', async (t) => {
  const out = await failsToStart(t, {
    PORT: String(await freePort()), ACCESS_TOKEN_TTL_MINUTES: '1440', REFRESH_TOKEN_TTL_DAYS: '1',
  });
  assert.ok(out.stderr.includes('ACCESS_TOKEN_TTL_MINUTES'));
});

test('DB에 접속할 수 없으면 이유를 출력하고 종료 코드 1이다', async (t) => {
  const url = new URL(process.env.DATABASE_URL);
  url.port = String(await freePort());
  const out = await failsToStart(t, { PORT: String(await freePort()), DATABASE_URL: url.href });
  assert.ok(url.password === '' || !(out.stderr + out.stdout).includes(url.password));
});

test('포트가 이미 쓰이면 종료 코드 1이다', async (t) => {
  const { server, port } = await occupy();
  t.after(() => server.close());
  await failsToStart(t, { PORT: String(port) });
});
