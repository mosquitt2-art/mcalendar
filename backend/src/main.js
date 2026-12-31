import { accountUseCases } from './application/account.js';
import { categoryUseCases } from './application/categories.js';
import { scheduleUseCases } from './application/schedules.js';
import { shareUseCases } from './application/shares.js';
import { createApp } from './http/app.js';
import { readConfig } from './infrastructure/config.js';
import { hashPassword, verifyPassword } from './infrastructure/password.js';
import { createCategoryRepository } from './infrastructure/postgres/category-repository.js';
import { createDb } from './infrastructure/postgres/db.js';
import { createScheduleRepository } from './infrastructure/postgres/schedule-repository.js';
import { createShareRepository } from './infrastructure/postgres/share-repository.js';
import { createUserRepository } from './infrastructure/postgres/user-repository.js';
import { createTokens } from './infrastructure/token.js';

/**
 * 저장소, 비밀번호, 토큰, 유스케이스를 이어 Express 앱을 만든다. 접속하거나 listen하지 않는다.
 * @param {{ config: ReturnType<typeof readConfig>, db: ReturnType<typeof createDb>, now: () => Date }} deps
 * @returns {import('express').Express}
 */
export function buildApp({ config, db, now }) {
  const users = createUserRepository(db);
  const categories = createCategoryRepository(db);
  const schedules = createScheduleRepository(db);
  const shares = createShareRepository(db);
  const tokens = createTokens(config);
  return createApp({
    account: accountUseCases({ users, passwords: { hashPassword, verifyPassword }, tokens, now }),
    categories: categoryUseCases({ categories }),
    schedules: scheduleUseCases({ schedules, categories, shares, now }),
    shares: shareUseCases({ shares, users, now }),
    isDatabaseConnected: db.isConnected,
    corsOrigin: config.corsOrigin,
    secureCookie: config.nodeEnv === 'production',
    showApiDocs: config.nodeEnv === 'development',
  });
}

if (import.meta.main) {
  let db;
  try {
    const config = readConfig();
    db = createDb(config.databaseUrl);
    const [{ version }] = await db.query("SELECT current_setting('server_version') AS version");
    console.info(`[db] 연결됨 version=${version}`);
    const app = buildApp({ config, db, now: () => new Date() });
    await new Promise((resolve, reject) => {
      app.listen(config.port, (error) => (error ? reject(error) : resolve()));
    });
    console.info(`[server] 시작 port=${config.port} env=${config.nodeEnv}`);
  } catch (error) {
    // localhost 접속 거부는 message가 빈 AggregateError다
    console.error(`[server] 시작 실패: ${error.message || error.code}`);
    process.exitCode = 1;
    await db?.close();
  }
}
