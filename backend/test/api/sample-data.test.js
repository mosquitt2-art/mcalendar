// BE-12: 예시 데이터 스크립트. 자식 프로세스로 실행해 이 테스트의 앱에 API를 보내게 한다
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { startApp } from './helper.js';

const app = await startApp();
after(() => app.close());

const backend = fileURLToPath(new URL('../..', import.meta.url));
// --env-file을 붙이지 않는다. DATABASE_URL은 setup.js가 테스트 DB로 바꾼 값이다
const run = (env = {}) => new Promise((resolve) => {
  execFile(process.execPath, ['test/sample-data.js'],
    { cwd: backend, env: { ...process.env, PORT: String(app.port), ...env }, timeout: 60_000 },
    (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr }));
});

const freePort = () => new Promise((resolve) => {
  const server = createServer().listen(0, () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

const counts = async () => (await app.db.query(`SELECT
  (SELECT count(*)::int FROM users) AS users, (SELECT count(*)::int FROM categories) AS categories,
  (SELECT count(*)::int FROM schedules) AS schedules, (SELECT count(*)::int FROM shares) AS shares,
  (SELECT count(*)::int FROM share_categories) AS share_categories,
  (SELECT count(*)::int FROM refresh_tokens) AS refresh_tokens`))[0];

const stopped = (result) => {
  assert.equal(result.code, 1, result.stderr + result.stdout);
  assert.equal(result.stderr.trim().split('\n').length, 1, result.stderr);
};

// 앞 단계의 DB 상태를 이어받으므로 한 테스트다
test('예시 데이터: 운영 설정과 서버 없음은 멈추고, 빈 DB에 한 번만 넣는다', async () => {
  stopped(await run({ NODE_ENV: 'production' }));
  assert.equal((await counts()).users, 0);

  stopped(await run({ PORT: String(await freePort()) }));
  assert.equal((await counts()).users, 0);

  const first = await run();
  assert.equal(first.code, 0, first.stderr);
  assert.match(first.stdout, /^로그인 식별자: seoyeon, minsu\r?$/m);
  const password = first.stdout.match(/^비밀번호: (\S+)\r?$/m)?.[1];
  assert.ok(password, first.stdout);

  const users = await app.db.query('SELECT login_id, name, birth_date FROM users ORDER BY login_id');
  assert.deepEqual(users, [
    { loginId: 'minsu', name: '김민수', birthDate: '1994-03-15' },
    { loginId: 'seoyeon', name: '이서연', birthDate: '1997-05-10' },
  ]);

  // 시나리오 1장의 7건
  const schedules = await app.db.query(`SELECT u.login_id, s.title, c.name AS category, s.start_date, s.end_date,
    s.start_time, s.end_time, s.repeat_type, s.repeat_until, s.is_completed
    FROM schedules s JOIN users u ON u.id = s.owner_id JOIN categories c ON c.id = s.category_id
    ORDER BY u.login_id DESC, s.start_date`);
  assert.deepEqual(schedules.map((s) => Object.values(s).join(' | ')), [
    ['seoyeon', '팀 회의', '업무', '2027-01-04', '2027-01-04', '10:00', '11:00', 'weekly', '2027-01-25', false],
    ['seoyeon', '분기 보고서', '업무', '2027-01-10', '2027-01-12', null, null, 'none', null, false],
    ['seoyeon', '치과', '기본', '2027-01-15', '2027-01-15', '14:00', '15:00', 'none', null, false],
    ['seoyeon', '월세 납부', '개인', '2027-01-31', '2027-01-31', null, null, 'monthly', null, false],
    ['minsu', '고객 미팅', '업무', '2027-01-14', '2027-01-14', '13:00', '14:00', 'none', null, false],
    ['minsu', '가족 여행', '개인', '2027-01-16', '2027-01-17', null, null, 'none', null, false],
    ['minsu', '병원', '기본', '2027-01-18', '2027-01-18', null, null, 'none', null, false],
  ].map((values) => values.join(' | ')));

  // 출력한 비밀번호로 로그인해 A의 목록을 본다
  const login = await app.fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ loginId: 'seoyeon', password }),
  });
  assert.equal(login.status, 200);
  const list = await app.fetch('/api/schedules', {
    headers: { Authorization: `Bearer ${login.body.accessToken}` },
  });
  assert.deepEqual(list.body.map((s) => [s.title, s.ownerDisplayName]), [
    ['팀 회의', '이서연(나)'], ['분기 보고서', '이서연(나)'], ['고객 미팅', '김민수(32)'],
    ['치과', '이서연(나)'], ['월세 납부', '이서연(나)'],
  ]);

  const before = await counts();
  stopped(await run());
  assert.deepEqual(await counts(), before);
});
