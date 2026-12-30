import { ConflictError, InputError } from '../../domain/errors.js';

/** @returns {import('../../application/ports.js').UserRepository} */
export function createUserRepository(db) {
  return {
    async create({ loginId, passwordHash, name, birthDate }) {
      try {
        // 한 문장이라 '기본' 카테고리까지 원자적이다(N-09)
        const [row] = await db.query(
          `WITH u AS (
             INSERT INTO users (login_id, password_hash, name, birth_date)
             VALUES ($1, $2, $3, $4) RETURNING id)
           INSERT INTO categories (owner_id, name, is_default)
           SELECT id, '기본', true FROM u RETURNING owner_id`,
          [loginId, passwordHash, name, birthDate],
        );
        return row.ownerId;
      } catch (error) {
        if (error.constraint === 'users_login_id_key') throw new ConflictError({ loginId: 'login_id_taken' });
        // PostgreSQL의 \s가 JavaScript보다 넓은 문자
        if (error.constraint === 'users_login_id_check') throw new InputError({ loginId: 'login_id_has_space' });
        throw error;
      }
    },
    async findByLoginId(loginId) {
      const [row] = await db.query('SELECT id, password_hash FROM users WHERE login_id = $1', [loginId]);
      return row ?? null;
    },
    async findById(userId) {
      const [row] = await db.query('SELECT id, name FROM users WHERE id = $1', [userId]);
      return row ?? null;
    },
    async saveRefreshToken({ userId, tokenHash, expiresAt, now }) {
      await db.query('DELETE FROM refresh_tokens WHERE user_id = $1 AND expires_at <= $2', [userId, now]);
      await db.query(
        'INSERT INTO refresh_tokens (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
        [tokenHash, userId, expiresAt],
      );
    },
    async findRefreshToken(tokenHash, now) {
      const [row] = await db.query(
        'SELECT user_id, expires_at FROM refresh_tokens WHERE token_hash = $1 AND expires_at > $2',
        [tokenHash, now],
      );
      return row ?? null;
    },
    async deleteRefreshToken(tokenHash) {
      const [row] = await db.query('DELETE FROM refresh_tokens WHERE token_hash = $1 RETURNING user_id', [tokenHash]);
      return row?.userId ?? null;
    },
  };
}
