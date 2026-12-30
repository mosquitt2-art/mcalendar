import { ConflictError, NotFoundError } from '../../domain/errors.js';
import { VISIBLE_CATEGORY } from './visibility.js';

const nameTaken = (error) => (error.constraint === 'categories_owner_id_name_key'
  ? new ConflictError({ name: 'category_name_taken' })
  : error);

/** @returns {import('../../application/ports.js').CategoryRepository} */
export function createCategoryRepository(db) {
  return {
    listOwned: (ownerId) =>
      db.query('SELECT id, name, is_default FROM categories WHERE owner_id = $1', [ownerId]),
    listVisible: (viewerId) => db.query(
      `SELECT c.id, c.owner_id, u.name AS owner_name, c.name, c.is_default
       FROM categories c JOIN users u ON u.id = c.owner_id WHERE ${VISIBLE_CATEGORY}`,
      [viewerId],
    ),
    async create(ownerId, name) {
      try {
        const [row] = await db.query(
          'INSERT INTO categories (owner_id, name) VALUES ($1, $2) RETURNING id',
          [ownerId, name],
        );
        return row.id;
      } catch (error) {
        throw nameTaken(error);
      }
    },
    async rename(ownerId, categoryId, name) {
      let rows;
      try {
        rows = await db.query(
          'UPDATE categories SET name = $3 WHERE id = $1 AND owner_id = $2 AND NOT is_default RETURNING id',
          [categoryId, ownerId, name],
        );
      } catch (error) {
        throw nameTaken(error);
      }
      if (!rows.length) throw new NotFoundError();
    },
    remove: (ownerId, categoryId) => db.transaction(async (query) => {
      // 그 사이 이 카테고리에 일정이 들어오지 못하게 먼저 잠근다(ERD 3.2)
      const locked = await query(
        'SELECT id FROM categories WHERE id = $1 AND owner_id = $2 AND NOT is_default FOR UPDATE',
        [categoryId, ownerId],
      );
      if (!locked.length) throw new NotFoundError();
      const moved = await query(
        `UPDATE schedules SET category_id = (SELECT id FROM categories WHERE owner_id = $2 AND is_default)
         WHERE category_id = $1 AND owner_id = $2 RETURNING id`,
        [categoryId, ownerId],
      );
      await query('DELETE FROM categories WHERE id = $1 AND owner_id = $2', [categoryId, ownerId]);
      return moved.length;
    }),
  };
}
