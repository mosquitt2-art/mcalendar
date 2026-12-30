// scenario-test.sh가 띄우는 서버. 백엔드 코드를 그대로 쓰고 현재 시각만 시나리오에 맞춘다.
// backend/test/setup.js를 먼저 불러와야 한다(테스트 DB로 바꾸고 비운다).
import { readConfig } from '../../backend/src/infrastructure/config.js';
import { createDb } from '../../backend/src/infrastructure/postgres/db.js';
import { buildApp } from '../../backend/src/main.js';

const port = Number(process.env.SCENARIO_PORT);
const config = readConfig();
if (!new URL(config.databaseUrl).pathname.endsWith('_test')) throw new Error('테스트 DB가 아닙니다');
const db = createDb(config.databaseUrl);

const listen = (at, onPort) => new Promise((resolve, reject) => {
  const now = new Date(at);
  buildApp({ config, db, now: () => now }).listen(onPort, '127.0.0.1', (error) => (error ? reject(error) : resolve()));
});
await listen('2027-01-13T10:00:00+09:00', port); // 시나리오 1장의 현재 시점
await listen('2027-01-20T10:00:00+09:00', port + 1); // 7일 뒤. 로그인 유지 기간 확인용
console.info('준비됨');
