// 사용자 시나리오 1장의 예시 데이터를 비운 개발 DB에 만든다.
// 개발 서버를 켜 둔 채 backend에서: node --env-file=.env test/sample-data.js
import { randomBytes } from 'node:crypto';
import { readConfig } from '../src/infrastructure/config.js';
import { createDb } from '../src/infrastructure/postgres/db.js';

const password = randomBytes(9).toString('base64url');
let created = false;

async function run() {
  const config = readConfig();
  if (config.nodeEnv === 'production') throw new Error('운영 설정에서는 실행하지 않습니다');

  // API로는 사용자가 있는지 알 수 없어 이것만 SQL로 본다
  const db = createDb(config.databaseUrl);
  try {
    const [{ exists }] = await db.query('SELECT EXISTS (SELECT 1 FROM users)');
    if (exists) throw new Error('사용자가 이미 있습니다. 빈 DB에서만 실행합니다');
  } finally {
    await db.close();
  }

  async function call(method, path, body, token) {
    const response = await fetch(`http://localhost:${config.port}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${method} ${path} ${response.status}`);
    return response.status === 204 ? null : response.json();
  }

  async function join(loginId, name, birthDate) {
    await call('POST', '/api/auth/signup', { loginId, password, name, birthDate });
    created = true;
    const { accessToken } = await call('POST', '/api/auth/login', { loginId, password });
    const api = (method, path, body) => call(method, path, body, accessToken);
    for (const category of ['업무', '개인']) await api('POST', '/api/categories', { name: category });
    const list = await api('GET', '/api/categories');
    return { api, categoryId: Object.fromEntries(list.map((c) => [c.name, c.id])) };
  }

  const a = await join('seoyeon', '이서연', '1997-05-10');
  const b = await join('minsu', '김민수', '1994-03-15');

  // [소유자, 제목, 카테고리, 시작일자, 종료일자, 시작시간, 종료시간, 반복, 반복 종료일]
  const schedules = [
    [a, '팀 회의', '업무', '2027-01-04', '2027-01-04', '10:00', '11:00', 'weekly', '2027-01-25'],
    [a, '분기 보고서', '업무', '2027-01-10', '2027-01-12'],
    [a, '치과', '기본', '2027-01-15', '2027-01-15', '14:00', '15:00'],
    [a, '월세 납부', '개인', '2027-01-31', '2027-01-31', null, null, 'monthly'],
    [b, '고객 미팅', '업무', '2027-01-14', '2027-01-14', '13:00', '14:00'],
    [b, '가족 여행', '개인', '2027-01-16', '2027-01-17'],
    [b, '병원', '기본', '2027-01-18', '2027-01-18'],
  ];
  for (const [user, title, category, startDate, endDate,
    startTime = null, endTime = null, repeatType = 'none', repeatUntil = null] of schedules) {
    await user.api('POST', '/api/schedules', {
      title, startDate, endDate, startTime, endTime, repeatType, repeatUntil,
      categoryId: user.categoryId[category],
    });
  }

  await a.api('POST', '/api/shares', { loginId: 'minsu', message: '프로젝트 일정을 맞추려고 합니다.' });
  const [share] = (await b.api('GET', '/api/shares')).received;
  await b.api('POST', `/api/shares/${share.id}/approve`, { categoryIds: [b.categoryId['업무']] });

  console.info('로그인 식별자: seoyeon, minsu');
  console.info(`비밀번호: ${password}`);
}

try {
  await run();
} catch (error) {
  const reason = [error.message, error.cause?.code, error.code].filter(Boolean).join(' ').replaceAll('\n', '; ');
  console.error(`예시 데이터 생성 실패: ${reason}${created ? '. DB를 비우고 다시 실행하세요' : ''}`);
  process.exitCode = 1;
}
