import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';

// date(1082)는 문자열 그대로, time(1083)은 HH:MM으로 읽는다(N-02)
pg.types.setTypeParser(1082, (value) => value);
pg.types.setTypeParser(1083, (value) => value.slice(0, 5));

const camelCase = (name) => name.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());

const run = async (target, text, params) => {
  const { rows } = await target.query(text, params);
  return rows.map((row) =>
    Object.fromEntries(Object.entries(row).map(([key, value]) => [camelCase(key), value])));
};

/**
 * @callback Query
 * @param {string} text  $1 매개변수를 쓴 SQL
 * @param {unknown[]} [params]
 * @returns {Promise<object[]>} 행 배열. 열 이름은 camelCase. 변경된 행이 필요하면 RETURNING을 쓴다
 * @throws pg의 오류 그대로(code, constraint)
 *
 * @callback Transaction
 * @param {(query: Query) => Promise<any>} work  받은 query만 써야 같은 트랜잭션이다
 * @returns {Promise<any>} work의 반환값. COMMIT한 뒤 돌려준다
 * @throws work가 던진 오류 객체 그대로. ROLLBACK한 뒤 던진다
 */

/**
 * 접속은 처음 query할 때 한다.
 * @param {string} databaseUrl
 * @returns {{ query: Query, transaction: Transaction, isConnected: () => Promise<boolean>, close: () => Promise<void> }}
 */
export function createDb(databaseUrl) {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  // 없으면 PostgreSQL이 다시 시작될 때 앱이 죽는다
  pool.on('error', (error) => console.error(`[db] 유휴 연결 오류 code=${error.code}`));

  return {
    query: (text, params) => run(pool, text, params),
    async transaction(work) {
      const client = await pool.connect();
      // 빌려 간 연결의 오류는 pool이 받지 않는다. 없으면 트랜잭션 중에 연결이 끊길 때 앱이 죽는다
      const onError = (error) => console.error(`[db] 트랜잭션 연결 오류 code=${error.code}`);
      client.on('error', onError);
      let broken = false;
      try {
        await client.query('BEGIN');
        const result = await work((text, params) => run(client, text, params));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          broken = true;
          console.error(`[db] ROLLBACK 실패 code=${rollbackError.code}`);
        }
        throw error;
      } finally {
        client.off('error', onError);
        client.release(broken);
      }
    },
    /** 3초 안에 응답하지 않으면 연결되지 않은 것으로 본다 */
    async isConnected() {
      const timeout = sleep(3000, null, { ref: false }).then(() => {
        throw Object.assign(new Error('응답 없음'), { code: 'TIMEOUT' });
      });
      try {
        await Promise.race([pool.query('SELECT 1'), timeout]);
        return true;
      } catch (error) {
        console.error(`[db] 연결 확인 실패 code=${error.code}`);
        return false;
      }
    },
    close: () => pool.end(),
  };
}
