import { ConflictError, NotFoundError } from '../../domain/errors.js';

const DUPLICATE = { requested: 'already_requested', active: 'already_active', canceled: 'canceled_before' };

// 열 이름은 두 고정 문자열 중 하나다
const updateStatus = async (query, shareId, userId, { by, from, to }) => {
  const column = by === 'owner' ? 'owner_id' : 'subscriber_id';
  const rows = await query(
    `UPDATE shares SET status = $3 WHERE id = $1 AND ${column} = $2 AND status = $4 RETURNING id`,
    [shareId, userId, to, from],
  );
  return rows.length > 0;
};

/** @returns {import('../../application/ports.js').ShareRepository} */
export function createShareRepository(db) {
  return {
    async create({ subscriberId, ownerId, message, requestedAt }) {
      try {
        const [row] = await db.query(
          'INSERT INTO shares (subscriber_id, owner_id, message, requested_at) VALUES ($1, $2, $3, $4) RETURNING id',
          [subscriberId, ownerId, message, requestedAt],
        );
        return row.id;
      } catch (error) {
        if (error.constraint !== 'shares_one_open_idx') throw error;
        const [open] = await db.query(
          `SELECT status FROM shares WHERE subscriber_id = $1 AND owner_id = $2
           AND status IN ('requested', 'active', 'canceled')`,
          [subscriberId, ownerId],
        );
        // 그 사이 거절되어 행이 없으면 '요청됨'으로 답한다
        throw new ConflictError({ loginId: DUPLICATE[open?.status ?? 'requested'] });
      }
    },
    changeStatus: (shareId, userId, transition) => updateStatus(db.query, shareId, userId, transition),
    changeStatusWithCategories: (shareId, userId, transition, categoryIds) => db.transaction(async (query) => {
      // 카테고리를 먼저 잠근다. 공유 행을 먼저 잠그면 카테고리 삭제와 교착이 생길 수 있다
      const owned = await query(
        'SELECT id FROM categories WHERE owner_id = $1 AND NOT is_default AND id = ANY($2::int[]) FOR KEY SHARE',
        [userId, categoryIds],
      );
      if (owned.length !== categoryIds.length) throw new NotFoundError();
      if (!(await updateStatus(query, shareId, userId, transition))) return false;
      await query('DELETE FROM share_categories WHERE share_id = $1', [shareId]);
      await query(
        'INSERT INTO share_categories (share_id, category_id, owner_id) SELECT $1, unnest($3::int[]), $2',
        [shareId, userId, categoryIds],
      );
      return true;
    }),
    async findById(shareId) {
      const [row] = await db.query('SELECT subscriber_id, owner_id, status FROM shares WHERE id = $1', [shareId]);
      return row ?? null;
    },
    listFor: (userId) => db.query(
      `SELECT s.id, s.subscriber_id, s.owner_id, s.message, s.status,
         COALESCE(json_agg(json_build_object('id', c.id, 'name', c.name))
           FILTER (WHERE c.id IS NOT NULL AND s.status = 'active'), '[]') AS shared_categories
       FROM shares s
       LEFT JOIN share_categories sc ON sc.share_id = s.id
       LEFT JOIN categories c ON c.id = sc.category_id
       WHERE $1 IN (s.subscriber_id, s.owner_id)
       GROUP BY s.id ORDER BY s.requested_at DESC, s.id DESC`,
      [userId],
    ),
    listCounterparts: (userId) => db.query(
      `SELECT u.id, u.login_id, u.name, u.birth_date,
         bool_or(s.subscriber_id = $1 AND s.status = 'active') AS is_active_owner
       FROM shares s
       JOIN users u ON u.id = CASE WHEN s.subscriber_id = $1 THEN s.owner_id ELSE s.subscriber_id END
       WHERE $1 IN (s.subscriber_id, s.owner_id)
       GROUP BY u.id`,
      [userId],
    ),
  };
}
