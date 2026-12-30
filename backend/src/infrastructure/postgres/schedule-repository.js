import { NotFoundError } from '../../domain/errors.js';
import { VISIBLE_CATEGORY } from './visibility.js';

const VISIBLE = `SELECT s.*, u.name AS owner_name, c.name AS category_name
  FROM schedules s JOIN categories c ON c.id = s.category_id JOIN users u ON u.id = s.owner_id
  WHERE ${VISIBLE_CATEGORY}`;

// 카테고리를 확인한 직후 삭제된 경우
const categoryGone = (error) =>
  (error.constraint === 'schedules_category_owner_fkey' ? new NotFoundError() : error);

const values = (f) => [
  f.title, f.startDate, f.endDate, f.startTime, f.endTime,
  f.repeatType, f.repeatDay, f.repeatMonth, f.repeatUntil,
];

/** @returns {import('../../application/ports.js').ScheduleRepository} */
export function createScheduleRepository(db) {
  const changed = async (text, params) => (await db.query(text, params)).length > 0;
  const first = async (text, params) => (await db.query(text, params))[0] ?? null;

  return {
    async create(ownerId, fields) {
      let row;
      try {
        row = await first(
          `INSERT INTO schedules (owner_id, category_id, title, start_date, end_date, start_time, end_time,
             repeat_type, repeat_day, repeat_month, repeat_until)
           SELECT c.owner_id, c.id, $3, $4, $5, $6, $7, $8, $9, $10, $11 FROM categories c
           WHERE c.owner_id = $1 AND CASE WHEN $2::int IS NULL THEN c.is_default ELSE c.id = $2 END
           RETURNING id`,
          [ownerId, fields.categoryId, ...values(fields)],
        );
      } catch (error) {
        throw categoryGone(error);
      }
      if (!row) throw new NotFoundError();
      return row.id;
    },
    findOwned: (ownerId, scheduleId) =>
      first('SELECT * FROM schedules WHERE id = $1 AND owner_id = $2', [scheduleId, ownerId]),
    async update(ownerId, scheduleId, fields) {
      let updated;
      try {
        updated = await changed(
          `UPDATE schedules s SET title = $4, start_date = $5, end_date = $6, start_time = $7, end_time = $8,
             repeat_type = $9, repeat_day = $10, repeat_month = $11, repeat_until = $12,
             is_completed = $13, category_id = c.id
           FROM categories c WHERE s.id = $1 AND s.owner_id = $2 AND c.id = $3 AND c.owner_id = $2
           RETURNING s.id`,
          [scheduleId, ownerId, fields.categoryId, ...values(fields), fields.isCompleted],
        );
      } catch (error) {
        throw categoryGone(error);
      }
      if (!updated) throw new NotFoundError();
    },
    // 읽은 뒤에 바뀌었으면 옮기지 않는다(N-06)
    move: (before, after) => changed(
      `UPDATE schedules SET start_date = $11, end_date = $12, start_time = $13, end_time = $14,
         repeat_day = $15, repeat_month = $16, repeat_until = $17
       WHERE id = $1 AND owner_id = $2
         AND (start_date, end_date, start_time, end_time, repeat_type, repeat_day, repeat_month, repeat_until)
           IS NOT DISTINCT FROM
             ($3::date, $4::date, $5::time, $6::time, $7::text, $8::smallint, $9::smallint, $10::date)
       RETURNING id`,
      [before.id, before.ownerId,
        before.startDate, before.endDate, before.startTime, before.endTime,
        before.repeatType, before.repeatDay, before.repeatMonth, before.repeatUntil,
        after.startDate, after.endDate, after.startTime, after.endTime,
        after.repeatDay, after.repeatMonth, after.repeatUntil],
    ),
    setCompletion: (ownerId, scheduleId, isCompleted) => changed(
      'UPDATE schedules SET is_completed = $3 WHERE id = $1 AND owner_id = $2 RETURNING id',
      [scheduleId, ownerId, isCompleted],
    ),
    remove: (ownerId, scheduleId) =>
      changed('DELETE FROM schedules WHERE id = $1 AND owner_id = $2 RETURNING id', [scheduleId, ownerId]),
    listVisible: (viewerId) => db.query(VISIBLE, [viewerId]),
    findVisible: (viewerId, scheduleId) => first(`${VISIBLE} AND s.id = $2`, [viewerId, scheduleId]),
  };
}
