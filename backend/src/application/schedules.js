import { koreaNow } from '../domain/dates.js';
import { displayNames, ownDisplayName } from '../domain/display-name.js';
import { ConflictError, NotFoundError, UnauthenticatedError } from '../domain/errors.js';
import {
  compareKorean, filterSchedules, sortCategories, sortOccurrences, sortSchedules,
} from '../domain/filter-sort.js';
import { scheduleProgress } from '../domain/progress.js';
import { lastEndDate, moveSchedule, occurrencesBetween, repeatBasis } from '../domain/recurrence.js';
import {
  toId, validateCompletion, validateMove, validateNewSchedule, validateOccurrenceQuery,
  validateScheduleQuery, validateScheduleUpdate,
} from '../domain/validation.js';

/**
 * @param {{ schedules: import('./ports.js').ScheduleRepository,
 *   categories: import('./ports.js').CategoryRepository,
 *   shares: import('./ports.js').ShareRepository, now: () => Date }} deps
 */
export function scheduleUseCases({ schedules, categories, shares, now }) {
  const log = (action, userId, scheduleId) =>
    console.info(`[schedule] ${action} userId=${userId} scheduleId=${scheduleId}`);

  // 일정을 먼저 읽고 부른다. 함께 읽으면 그 사이 승인된 공유의 이름이 빌 수 있다
  async function ownerNames(userId, at) {
    const names = displayNames(await shares.listCounterparts(userId), koreaNow(at).date);
    return (s) => (s.ownerId === userId ? ownDisplayName(s.ownerName) : names.get(s.ownerId));
  }

  // 목록 항목, 회차, 상세의 공통 필드(N-12: 하나씩 적는다)
  const base = (s, userId, nameOf) => ({
    title: s.title,
    isMine: s.ownerId === userId,
    ownerDisplayName: nameOf(s),
    categoryName: s.categoryName,
    startTime: s.startTime,
    endTime: s.endTime,
    repeatType: s.repeatType,
  });

  return {
    async create(userId, input) {
      const value = validateNewSchedule(input);
      const scheduleId = await schedules.create(userId, { ...value, ...repeatBasis(value, null) });
      log('등록', userId, scheduleId);
    },
    async update(userId, scheduleId, input) {
      const value = validateScheduleUpdate(input);
      const id = toId(scheduleId);
      const previous = await schedules.findOwned(userId, id);
      if (!previous) throw new NotFoundError();
      await schedules.update(userId, id, { ...value, ...repeatBasis(value, previous) });
      log('수정', userId, id);
    },
    async remove(userId, scheduleId) {
      const id = toId(scheduleId);
      if (!(await schedules.remove(userId, id))) throw new NotFoundError();
      log('삭제', userId, id);
    },
    async setCompletion(userId, scheduleId, input) {
      const { isCompleted } = validateCompletion(input);
      const id = toId(scheduleId);
      if (!(await schedules.setCompletion(userId, id, isCompleted))) throw new NotFoundError();
      console.info(`[schedule] 완료 변경 userId=${userId} scheduleId=${id} isCompleted=${isCompleted}`);
    },
    async move(userId, scheduleId, input) {
      const request = validateMove(input);
      const id = toId(scheduleId);
      const before = await schedules.findOwned(userId, id);
      if (!before) throw new NotFoundError();
      if (!(await schedules.move(before, moveSchedule(before, request)))) throw new ConflictError();
      log('이동', userId, id);
    },
    async list(userId, query) {
      const filter = validateScheduleQuery(query);
      const at = now();
      const current = koreaNow(at);
      const visible = (await schedules.listVisible(userId)).map((s) =>
        ({ ...s, lastEndDate: lastEndDate(s), progress: scheduleProgress(s, current) }));
      const found = sortSchedules(
        filterSchedules(visible, await categories.listVisible(userId), filter), filter.sort);
      const nameOf = await ownerNames(userId, at);
      return found.map((s) => ({
        id: s.id,
        ...base(s, userId, nameOf),
        startDate: s.startDate,
        lastEndDate: s.lastEndDate,
        isCompleted: s.isCompleted,
        progress: s.progress,
      }));
    },
    async listOccurrences(userId, query) {
      const { userIds, categoryIds, from, to } = validateOccurrenceQuery(query);
      const visible = await schedules.listVisible(userId);
      const found = filterSchedules(visible, await categories.listVisible(userId),
        { userIds, categoryIds, progress: [], from: null, to: null });
      const nameOf = await ownerNames(userId, now());
      return sortOccurrences(found.flatMap((s) => occurrencesBetween(s, from, to).map((o) => ({
        scheduleId: s.id,
        ...base(s, userId, nameOf),
        startDate: o.startDate,
        endDate: o.endDate,
        firstStart: { startDate: s.startDate, startTime: s.startTime },
      }))));
    },
    async get(userId, scheduleId) {
      const s = await schedules.findVisible(userId, toId(scheduleId));
      if (!s) throw new NotFoundError();
      const at = now();
      const nameOf = await ownerNames(userId, at);
      return {
        id: s.id,
        ...base(s, userId, nameOf),
        categoryId: s.categoryId,
        startDate: s.startDate,
        endDate: s.endDate,
        repeatUntil: s.repeatUntil,
        isCompleted: s.isCompleted,
        progress: scheduleProgress(s, koreaNow(at)),
      };
    },
    async getFilterOptions(userId) {
      const visible = await categories.listVisible(userId);
      const counterparts = await shares.listCounterparts(userId);
      const names = displayNames(counterparts, koreaNow(now()).date);
      const categoriesOf = (ownerId) => sortCategories(visible.filter((c) => c.ownerId === ownerId))
        .map(({ id, name }) => ({ id, name }));
      const self = visible.find((c) => c.ownerId === userId);
      // '기본'이 없으면 없는 사용자다(개발 DB를 다시 만든 경우)
      if (!self) throw new UnauthenticatedError();
      const owners = counterparts.filter((u) => u.isActiveOwner)
        .toSorted((a, b) => compareKorean(a.name, b.name) || a.id - b.id);
      return [
        { userId, displayName: ownDisplayName(self.ownerName), categories: categoriesOf(userId) },
        ...owners.map((u) => ({ userId: u.id, displayName: names.get(u.id), categories: categoriesOf(u.id) })),
      ];
    },
  };
}
