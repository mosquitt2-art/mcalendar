import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { assertTestDatabase } from './setup.js';
import { createDb } from '../src/infrastructure/postgres/db.js';

const db = createDb(process.env.DATABASE_URL);
after(() => db.close());

const insertUser = (query, loginId) => query(
  'INSERT INTO users (login_id, password_hash, name, birth_date) VALUES ($1, $2, $3, $4) RETURNING id, login_id, birth_date',
  [loginId, 'hash', '이서연', '1997-05-10'],
);
const countUsers = async (loginId) =>
  (await db.query('SELECT id FROM users WHERE login_id = $1', [loginId])).length;

test('뉴욕 시간대에서 date와 time이 문자열 그대로 나오고 열 이름이 camelCase다', async () => {
  assert.equal(new Date(2027, 0, 1).getTimezoneOffset(), 300);
  const [user] = await insertUser(db.query, 'dates');
  assert.equal(user.loginId, 'dates');
  assert.equal(user.birthDate, '1997-05-10');
  assert.equal(typeof user.id, 'number');
  const [category] = await db.query(
    'INSERT INTO categories (owner_id, name) VALUES ($1, $2) RETURNING id, is_default',
    [user.id, '업무'],
  );
  assert.equal(category.isDefault, false);
  const insert = (start, end) => db.query(
    `INSERT INTO schedules (owner_id, category_id, title, start_date, end_date, start_time, end_time)
     VALUES ($1, $2, '치과', '2027-01-15', '2027-01-15', $3, $4)
     RETURNING owner_id, start_date, end_date, start_time, end_time, repeat_until`,
    [user.id, category.id, start, end],
  );
  assert.deepEqual(await insert('10:00', '11:00'), [{
    ownerId: user.id, startDate: '2027-01-15', endDate: '2027-01-15',
    startTime: '10:00', endTime: '11:00', repeatUntil: null,
  }]);
  const [allDay] = await insert(null, null);
  assert.equal(allDay.startTime, null);
  assert.equal(allDay.endTime, null);
});

test('timestamptz는 Date, bytea는 Buffer다', async () => {
  const [user] = await insertUser(db.query, 'token');
  const [row] = await db.query(
    'INSERT INTO refresh_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, $3) RETURNING token_hash, expires_at',
    [Buffer.from('abc'), user.id, '2027-01-13T01:00:00Z'],
  );
  assert.deepEqual(row.tokenHash, Buffer.from('abc'));
  assert.equal(row.expiresAt.toISOString(), '2027-01-13T01:00:00.000Z');
});

test('결과가 없으면 빈 배열이다', async () => {
  assert.deepEqual(await db.query('SELECT id FROM users WHERE login_id = $1', ['none']), []);
  assert.deepEqual(await db.query('UPDATE users SET name = name WHERE login_id = $1', ['none']), []);
});

test('transaction은 반환값을 돌려주고 저장한다', async () => {
  const result = await db.transaction(async (query) => {
    await insertUser(query, 'committed');
    return 42;
  });
  assert.equal(result, 42);
  assert.equal(await countUsers('committed'), 1);
});

test('work가 던지면 같은 오류 객체가 나오고 저장하지 않는다', async () => {
  const boom = new Error('boom');
  await assert.rejects(
    db.transaction(async (query) => {
      await insertUser(query, 'rolledback');
      throw boom;
    }),
    (error) => error === boom,
  );
  assert.equal(await countUsers('rolledback'), 0);
});

test('제약 위반은 code와 constraint를 남기고, 그 뒤에도 query가 된다', async () => {
  await insertUser(db.query, 'unique');
  const expected = { code: '23505', constraint: 'users_login_id_key' };
  await assert.rejects(insertUser(db.query, 'unique'), expected);
  await assert.rejects(db.transaction(async (query) => {
    await insertUser(query, 'beside');
    await insertUser(query, 'unique');
  }), expected);
  assert.equal(await countUsers('beside'), 0);
  assert.equal(await countUsers('unique'), 1);
});

test('실패한 트랜잭션이 연결을 새게 하지 않는다', async () => {
  for (let i = 0; i < 25; i += 1) {
    await assert.rejects(db.transaction(async () => { throw new Error('x'); }));
  }
  assert.equal((await db.query('SELECT 1 AS one'))[0].one, 1);
});

async function terminate(pid) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await assertTestDatabase(client);
    await client.query('SELECT pg_terminate_backend($1, 5000)', [pid]);
  } finally {
    await client.end();
  }
}
const pidOf = async (query) => (await query('SELECT pg_backend_pid() AS pid'))[0].pid;
const onlyShortStrings = (mock) => {
  for (const { arguments: args } of mock.mock.calls) {
    assert.ok(args.every((arg) => typeof arg === 'string'), '로그에 오류 객체를 통째로 넘겼다');
    assert.match(args[0], /^\[db\] /);
  }
};

test('유휴 연결이 끊겨도 죽지 않고 다음 query가 된다', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  await terminate(await pidOf(db.query));
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal((await db.query('SELECT 1 AS one'))[0].one, 1);
  assert.ok(log.mock.callCount() >= 1);
  onlyShortStrings(log);
});

test('ROLLBACK이 실패해도 원래 오류를 던지고 그 연결을 버린다', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const boom = new Error('boom');
  await assert.rejects(
    db.transaction(async (query) => {
      await terminate(await pidOf(query));
      throw boom;
    }),
    (error) => error === boom,
  );
  assert.equal((await db.query('SELECT 1 AS one'))[0].one, 1);
  onlyShortStrings(log);
});

test('assertTestDatabase는 테스트 DB를 통과시키고 다른 DB를 거부한다', async () => {
  const devUrl = new URL(process.env.DATABASE_URL);
  devUrl.pathname = devUrl.pathname.replace(/_test$/, '');
  for (const [url, ok] of [[process.env.DATABASE_URL, true], [devUrl.href, false]]) {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    const sent = [];
    const spy = { query: (sql) => { sent.push(sql); return client.query(sql); } };
    try {
      if (ok) await assertTestDatabase(spy);
      else await assert.rejects(assertTestDatabase(spy), new RegExp(devUrl.pathname.slice(1)));
    } finally {
      await client.end();
    }
    assert.deepEqual(sent, ['SELECT current_database()']);
  }
});

test('없는 DB면 테스트가 시작되지 않는다', () => {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = '/mcalendar_no_such_db';
  const result = spawnSync(process.execPath, ['--import', './test/setup.js', '-e', 'console.log("ran")'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, DATABASE_URL: url.href },
    encoding: 'utf8',
    timeout: 20000,
  });
  assert.notEqual(result.status, 0);
  assert.ok(!result.stdout.includes('ran'));
});
