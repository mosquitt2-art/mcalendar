// 목록과 캘린더가 함께 쓴다(L-09).
import { overlapsPeriod } from './recurrence.js';

/** 필터(A-08, 09). categories는 볼 수 있는 카테고리 전체 */
export function filterSchedules(schedules, categories, { userIds, categoryIds, progress, from, to }) {
  // 고른 카테고리의 소유자. 볼 수 없는 카테고리는 여기서 빠진다
  const owners = new Set(categories.filter((c) => categoryIds.includes(c.id)).map((c) => c.ownerId));
  return schedules.filter((s) =>
    (userIds.length === 0 || userIds.includes(s.ownerId) || owners.has(s.ownerId))
    && (!owners.has(s.ownerId) || categoryIds.includes(s.categoryId))
    && (progress.length === 0 || progress.includes(s.progress))
    && overlapsPeriod(s, from, to));
}

const korean = new Intl.Collator('ko');
const order = (a, b) => (a < b ? -1 : Number(a > b));
const PROGRESS_ORDER = ['overdue', 'in_progress', 'not_started', 'completed'];

const COMPARE = {
  start_date: () => 0, // 공통 순서가 시작일자부터다
  // 끝없는 반복(null)은 맨 뒤
  end_date: (a, b) => order(a.lastEndDate ?? '~', b.lastEndDate ?? '~'),
  owner: (a, b) => korean.compare(a.ownerName, b.ownerName),
  category: (a, b) => korean.compare(a.categoryName, b.categoryName),
  progress: (a, b) => PROGRESS_ORDER.indexOf(a.progress) - PROGRESS_ORDER.indexOf(b.progress),
};

/** 정렬(A-10, 18). 값이 같으면 시작일자, 제목, id 순 */
export function sortSchedules(schedules, sort) {
  return schedules.toSorted((a, b) =>
    COMPARE[sort](a, b)
    || order(a.startDate, b.startDate)
    || korean.compare(a.title, b.title)
    || a.id - b.id);
}

export const compareKorean = (a, b) => korean.compare(a, b);

/** '기본'이 먼저, 나머지는 이름 가나다순 */
export function sortCategories(categories) {
  return categories.toSorted((a, b) =>
    Boolean(b.isDefault) - Boolean(a.isDefault) || korean.compare(a.name, b.name));
}

/** 시작일자, 시작시간(종일이 먼저), 제목, 일정 ID 순 */
export function sortOccurrences(occurrences) {
  return occurrences.toSorted((a, b) =>
    order(a.startDate, b.startDate)
    || order(a.startTime ?? '', b.startTime ?? '')
    || korean.compare(a.title, b.title)
    || a.scheduleId - b.scheduleId);
}
