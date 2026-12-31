import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import config from './vite.config.js';

// 개발자의 .env와 셸 값을 보지 않도록 빈 폴더에서 실행한다
const cwd = process.cwd();
const saved = process.env.VITE_API_BASE_URL;
let dir;

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'mcalendar-vite-'));
  process.chdir(dir);
});

beforeEach(() => {
  delete process.env.VITE_API_BASE_URL;
  rmSync('.env', { force: true });
});

after(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
  if (saved === undefined) delete process.env.VITE_API_BASE_URL;
  else process.env.VITE_API_BASE_URL = saved;
});

const load = (mode = 'production') => config({ mode });
const envFile = (value) => writeFileSync('.env', `VITE_API_BASE_URL=${value}\n`);

test('.env 파일의 값으로 통과한다', () => {
  envFile('http://localhost:3000');
  const { server, plugins } = load();
  assert.equal(server.port, 5173);
  assert.equal(server.strictPort, true);
  assert.equal(server.proxy, undefined);
  assert.ok(plugins.flat().length > 0);
});

test('셸의 값으로 통과한다', () => {
  process.env.VITE_API_BASE_URL = 'https://api.example.com';
  assert.doesNotThrow(() => load());
});

test('셸의 값이 .env보다 우선한다', () => {
  envFile('ftp://a');
  process.env.VITE_API_BASE_URL = 'http://localhost:3000';
  assert.doesNotThrow(() => load());

  envFile('http://localhost:3000');
  process.env.VITE_API_BASE_URL = 'ftp://a';
  assert.throws(() => load(), /VITE_API_BASE_URL/);
});

test('값이 없거나 origin이 아니면 거부한다', () => {
  const bad = [undefined, '', 'http://localhost:3000/', 'http://localhost:3000/api', 'localhost:3000', 'ftp://a'];
  for (const mode of ['development', 'production']) {
    for (const value of bad) {
      if (value === undefined) delete process.env.VITE_API_BASE_URL;
      else process.env.VITE_API_BASE_URL = value;
      assert.throws(() => load(mode), /VITE_API_BASE_URL/, `${mode} ${value}`);
    }
  }
});
