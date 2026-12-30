// API 테스트 공통 보조. 계획 be06-12 1.3의 계약을 따른다.
import assert from 'node:assert/strict';
import { createPrivateKey } from 'node:crypto';
import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { SignJWT } from 'jose';
import { buildApp } from '../../src/main.js';
import { readConfig } from '../../src/infrastructure/config.js';
import { createDb } from '../../src/infrastructure/postgres/db.js';

/** 시나리오의 현재 시점. 2027-01-13 10:00 한국 시간 */
export const NOW = new Date('2027-01-13T10:00:00+09:00');

const error = (message, fields) => (fields ? { message, fields } : { message });
/** 명세의 오류 본문 */
export const ERR = {
  unauthorized: error('다시 로그인하세요.'),
  notFound: error('이미 변경된 내용입니다. 새로 불러왔습니다.'),
  changed: error('이미 변경된 내용입니다. 새로 불러왔습니다.'),
  media: error('JSON 형식의 요청만 받습니다.'),
  internal: error('서버 오류가 발생했습니다.'),
  invalid: (fields) => error('입력 내용을 확인하세요.', fields),
  field: (name, message) => error(message, { [name]: message }),
};

export function expect(result, status, body) {
  assert.deepEqual({ status: result.status, body: result.body }, { status, body });
}

const parse = (text) => {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

// 한 파일의 앱들이 함께 쓴다
const logs = [];
const collect = (...args) => {
  if (args.some((a) => typeof a !== 'string')) throw new Error('로그 인자는 문자열이어야 합니다');
  logs.push(args.join(' '));
};

export async function startApp({ env = {} } = {}) {
  console.info = collect;
  console.error = collect;
  const config = readConfig({ ...process.env, ...env });
  const db = createDb(config.databaseUrl);
  let current = NOW;
  const server = buildApp({ config, db, now: () => current }).listen(0);
  await once(server, 'listening');
  const { port } = server.address();
  const url = `http://localhost:${port}`;
  const key = createPrivateKey({ key: config.jwtPrivateJwk, format: 'jwk' });

  async function request(path, init = {}) {
    const response = await fetch(url + path, init);
    const body = parse(await response.text());
    if (process.env.RECORD_FILE) {
      appendFileSync(process.env.RECORD_FILE, `${JSON.stringify({
        method: init.method ?? 'GET', path, status: response.status,
        requestBody: typeof init.body === 'string' ? parse(init.body) : undefined, body,
      })}\n`);
    }
    return { status: response.status, headers: response.headers, body };
  }

  async function addUser(loginId, name, birthDate) {
    const [row] = await db.query(
      `WITH u AS (INSERT INTO users (login_id, password_hash, name, birth_date)
                  VALUES ($1, 'x', $2, $3) RETURNING id)
       INSERT INTO categories (owner_id, name, is_default) SELECT id, '기본', true FROM u
       RETURNING id, owner_id`,
      [loginId, name, birthDate],
    );
    const accessToken = await new SignJWT({
      iss: config.jwtIssuer, aud: 'mcalendar-api', sub: String(row.ownerId),
      iat: NOW.getTime() / 1000, exp: Date.UTC(2100, 0, 1) / 1000,
    }).setProtectedHeader({ alg: 'ES256', kid: config.jwtPrivateJwk.kid }).sign(key);
    return {
      id: row.ownerId, loginId, defaultCategoryId: row.id, accessToken,
      api(method, path, body) {
        const headers = { Authorization: `Bearer ${accessToken}` };
        if (method === 'GET') return request(path, { method, headers });
        headers['Content-Type'] = 'application/json';
        return request(path, { method, headers, body: JSON.stringify(body ?? {}) });
      },
    };
  }

  async function addCategory(user, name) {
    const [row] = await db.query(
      'INSERT INTO categories (owner_id, name) VALUES ($1, $2) RETURNING id', [user.id, name]);
    return row.id;
  }

  async function addSchedule(user, fields = {}) {
    const s = {
      title: '일정', startDate: '2027-01-15', startTime: null, endTime: null, categoryId: '기본',
      repeatType: 'none', repeatDay: null, repeatMonth: null, repeatUntil: null, isCompleted: false,
      ...fields,
    };
    const [row] = await db.query(
      `INSERT INTO schedules (owner_id, category_id, title, start_date, end_date, start_time, end_time,
         repeat_type, repeat_day, repeat_month, repeat_until, is_completed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [user.id, s.categoryId === '기본' ? user.defaultCategoryId : s.categoryId, s.title, s.startDate,
        s.endDate ?? s.startDate, s.startTime, s.endTime, s.repeatType, s.repeatDay, s.repeatMonth,
        s.repeatUntil, s.isCompleted],
    );
    return row.id;
  }

  async function addShare(subscriber, owner, categoryIds, status = 'active') {
    const [row] = await db.query(
      `INSERT INTO shares (subscriber_id, owner_id, message, requested_at, status)
       VALUES ($1, $2, '공유 요청', $3, $4) RETURNING id`,
      [subscriber.id, owner.id, current, status],
    );
    await db.query(
      `INSERT INTO share_categories (share_id, category_id, owner_id)
       SELECT $1, unnest($2::int[]), $3`, [row.id, categoryIds, owner.id]);
    return row.id;
  }

  /** table의 쓰기를 막아 둔 채 모든 요청이 쓰기 직전까지 오게 한 뒤 함께 풀어 준다(8.3) */
  async function race(table, calls) {
    let pending = [];
    try {
      await db.transaction(async (query) => {
        await query(`LOCK TABLE ${table} IN SHARE ROW EXCLUSIVE MODE`);
        pending = calls.map((call) => call());
        const settled = Promise.allSettled(pending);
        for (const deadline = Date.now() + 5000; ;) {
          const [{ count }] = await query(
            'SELECT count(*)::int AS count FROM pg_locks WHERE relation = $1::regclass AND NOT granted',
            [table]);
          if (count === calls.length) return;
          if (Date.now() > deadline) throw new Error(`경합을 만들지 못함: ${table} 대기 ${count}/${calls.length}`);
          await Promise.race([sleep(20), settled.then(() => sleep(20))]);
        }
      });
    } catch (cause) {
      await Promise.allSettled(pending);
      throw cause;
    }
    return Promise.all(pending);
  }

  return {
    url, port, db, logs, fetch: request, addUser, addCategory, addSchedule, addShare, race,
    setNow: (date) => { current = date; },
    async close() {
      server.closeAllConnections();
      server.close();
      await db.close();
    },
  };
}

/** 로그인 없이 보내는 JSON 요청 */
export const send = (app, method, path, body = {}, headers = {}) => app.fetch(path, {
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

/** 모든 테이블의 내용. 거부한 요청이 아무것도 바꾸지 않았는지 볼 때 쓴다 */
export async function snapshot(app) {
  const rows = {};
  for (const table of ['users', 'refresh_tokens', 'categories', 'schedules', 'shares', 'share_categories']) {
    rows[table] = (await app.db.query(`SELECT to_jsonb(t)::text AS row FROM ${table} t ORDER BY 1`)).map((r) => r.row);
  }
  return rows;
}

/** users는 통과하고 '기본' 카테고리 INSERT만 실패하게 해 500을 만든다. 테스트가 끝나면 지운다 */
export async function blockSignup(t, app) {
  const drop = () => app.db.query('ALTER TABLE categories DROP CONSTRAINT IF EXISTS test_block');
  await drop();
  t.after(drop);
  await app.db.query("ALTER TABLE categories ADD CONSTRAINT test_block CHECK (name <> '기본') NOT VALID");
}
