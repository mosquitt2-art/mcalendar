// 테스트 공통 준비: 시간대(T-04), 테스트 DB 확인과 초기화(T-05), 고정 환경 변수.
// --import로 테스트 실행기와 파일별 자식 프로세스에서 모두 실행된다.
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';

process.env.TZ = 'America/New_York';
if (new Date(2027, 0, 1).getTimezoneOffset() !== 300) {
  throw new Error('시간대를 America/New_York으로 바꾸지 못했습니다');
}

const url = new URL(process.env.DATABASE_URL);
if (!url.pathname.endsWith('_test')) url.pathname += '_test';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
Object.assign(process.env, {
  DATABASE_URL: url.href,
  NODE_ENV: 'development',
  PORT: '3000',
  JWT_ISSUER: 'http://localhost:3000',
  ACCESS_TOKEN_TTL_MINUTES: '10',
  REFRESH_TOKEN_TTL_DAYS: '7',
  CORS_ORIGIN: 'http://localhost:5173',
  JWT_PRIVATE_JWK: JSON.stringify({ ...privateKey.export({ format: 'jwk' }), kid: 'test' }),
});

/**
 * 접속한 DB의 이름이 _test로 끝나지 않으면 던진다. 보내는 SQL은 SELECT current_database() 하나다.
 * @param {{ query: (sql: string) => Promise<{ rows: object[] }> }} client
 */
export async function assertTestDatabase(client) {
  const { rows } = await client.query('SELECT current_database()');
  const name = rows[0].current_database;
  if (!name.endsWith('_test')) {
    throw new Error(`테스트 DB가 아닙니다: ${name} (이름이 _test로 끝나야 합니다)`);
  }
}

const client = new pg.Client({ connectionString: url.href });
try {
  await client.connect();
  await assertTestDatabase(client);
  await client.query(
    'TRUNCATE users, refresh_tokens, categories, schedules, shares, share_categories RESTART IDENTITY',
  );
} finally {
  await client.end();
}
