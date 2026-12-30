// 회차는 저장하지 않고 여기서만 계산한다(L-08).
import { addDays, addMinutes, addMonths, daysBetween, minutesBetween, monthsBetween } from './dates.js';
import { ConflictError, InputError } from './errors.js';

// 매일·매주는 일 단위, 매월·매년은 월 단위
const STEP = { daily: 1, weekly: 7, monthly: 1, yearly: 12 };
const byMonth = (type) => type === 'monthly' || type === 'yearly';

/** n번째(0부터) 회차의 시작일자. 없으면 null */
function nthStart(schedule, n) {
  const { startDate, repeatType, repeatDay, repeatUntil } = schedule;
  let start;
  if (repeatType === 'none') start = n === 0 ? startDate : null;
  else if (byMonth(repeatType)) start = addMonths(startDate, n * STEP[repeatType], repeatDay);
  else start = addDays(startDate, n * STEP[repeatType]);
  return start && repeatUntil && start > repeatUntil ? null : start;
}

/** from 이후까지 이어지는 회차를 시작일자순으로. from이 null이면 첫 회차부터 */
function* occurrencesFrom(schedule, from) {
  const { startDate, endDate, repeatType } = schedule;
  const length = daysBetween(startDate, endDate);
  const step = STEP[repeatType];
  let n = 0;
  if (from !== null && repeatType !== 'none') {
    n = Math.max(0, byMonth(repeatType)
      ? Math.floor(monthsBetween(startDate, from) / step) - 1
      : Math.ceil((daysBetween(startDate, from) - length) / step));
  }
  for (let start = nthStart(schedule, n); start; start = nthStart(schedule, ++n)) {
    // 9999년을 넘는 종료일자는 마지막 날로 둔다
    const end = addDays(start, length) ?? '9999-12-31';
    if (from === null || end >= from) yield { startDate: start, endDate: end };
  }
}

/** 조회 기간(양 끝 포함)과 겹치는 회차. 기간에 맞춰 자르지 않는다 */
export function occurrencesBetween(schedule, from, to) {
  const result = [];
  for (const occurrence of occurrencesFrom(schedule, from)) {
    if (occurrence.startDate > to) break;
    result.push(occurrence);
  }
  return result;
}

/** 한 회차라도 기간과 겹치는지. null인 쪽은 제한이 없다 */
export function overlapsPeriod(schedule, from, to) {
  const { value } = occurrencesFrom(schedule, from).next();
  return value !== undefined && (to === null || value.startDate <= to);
}

/** repeatUntil이 있는 반복 일정의 마지막 n */
function lastIndex(schedule) {
  const { startDate, repeatType, repeatUntil } = schedule;
  const span = byMonth(repeatType) ? monthsBetween : daysBetween;
  const n = Math.floor(span(startDate, repeatUntil) / STEP[repeatType]);
  return nthStart(schedule, n) === null ? n - 1 : n;
}

/** 마지막 회차의 종료일자(A-18). 계속 반복하면 null */
export function lastEndDate(schedule) {
  const { startDate, endDate, repeatType, repeatUntil } = schedule;
  if (repeatType === 'none') return endDate;
  if (repeatUntil === null) return null;
  const start = nthStart(schedule, lastIndex(schedule));
  return addDays(start, daysBetween(startDate, endDate)) ?? '9999-12-31';
}

const dayOf = (date) => Number(date.slice(8));
const monthOf = (date) => Number(date.slice(5, 7));

/** 저장할 반복 기준일(A-19). previous는 등록이면 null */
export function repeatBasis(input, previous) {
  const { startDate, repeatType } = input;
  if (previous && previous.startDate === startDate && previous.repeatType === repeatType) {
    return { repeatDay: previous.repeatDay, repeatMonth: previous.repeatMonth };
  }
  return {
    repeatDay: byMonth(repeatType) ? dayOf(startDate) : null,
    repeatMonth: repeatType === 'yearly' ? monthOf(startDate) : null,
  };
}

/**
 * 드래그 이동 결과(A-05, A-17). 첫 회차의 값을 돌려준다.
 * @throws {ConflictError} 화면이 본 일정이 지금과 다름
 * @throws {InputError} 결과 날짜가 다룰 수 있는 범위를 벗어남
 */
export function moveSchedule(schedule, { occurrenceStart, newStart, firstStart }) {
  const from = occurrenceStart.startDate;
  const to = newStart.startDate;
  if (firstStart.startDate !== schedule.startDate || firstStart.startTime !== schedule.startTime
    || occurrenceStart.startTime !== schedule.startTime
    || !occurrencesBetween(schedule, from, from).some((o) => o.startDate === from)) {
    throw new ConflictError();
  }

  const allDay = schedule.startTime === null;
  const minutes = allDay ? null
    : minutesBetween(schedule.startDate, schedule.startTime, schedule.endDate, schedule.endTime);
  // 24시간 이상인 일정은 날짜만 옮긴다(A-17)
  const startTime = allDay || minutes >= 1440 ? schedule.startTime : newStart.startTime;

  let { startDate, repeatDay, repeatMonth, repeatUntil } = schedule;
  if (from !== to) {
    if (byMonth(schedule.repeatType)) {
      repeatDay = dayOf(to);
      repeatMonth = schedule.repeatType === 'yearly' ? monthOf(to) : null;
      startDate = addMonths(startDate, monthsBetween(from, to), repeatDay);
      if (repeatUntil !== null) {
        const months = lastIndex(schedule) * STEP[schedule.repeatType];
        repeatUntil = startDate && addMonths(startDate, months, repeatDay);
      }
    } else {
      const moved = daysBetween(from, to);
      startDate = addDays(startDate, moved);
      if (repeatUntil !== null) repeatUntil = addDays(repeatUntil, moved);
    }
  }
  if (startDate === null || (schedule.repeatUntil !== null && repeatUntil === null)) {
    throw new InputError();
  }

  let endDate;
  let endTime = null;
  if (allDay) {
    endDate = addDays(startDate, daysBetween(schedule.startDate, schedule.endDate));
  } else {
    const end = addMinutes(startDate, startTime, minutes);
    endDate = end && end.date;
    endTime = end && end.time;
  }
  if (endDate === null) throw new InputError();

  return { startDate, endDate, startTime, endTime, repeatDay, repeatMonth, repeatUntil };
}
