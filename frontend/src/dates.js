import { language, t } from './i18n.js';

// 날짜는 'YYYY-MM-DD' 문자열. 연도는 1000~9999만 다룬다. 계산은 UTC로만 한다(N-01).
const DAY = 86_400_000;

const korea = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
});

/** @param {Date} [now]  @returns {string} 한국 날짜 */
export function today(now = new Date()) {
  const p = Object.fromEntries(korea.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day}`;
}

const toTime = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

/** @returns {string | null} 연도 범위를 벗어나면 null */
export function addDays(date, days) {
  const t = new Date(toTime(date) + days * DAY);
  const year = t.getUTCFullYear();
  if (!(year >= 1000 && year <= 9999)) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${year}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** base와 연도가 같으면 연도를 뺀다 */
export const formatDate = (date, base = today()) =>
  date.slice(0, 4) === base.slice(0, 4) ? date.slice(5) : date;

export const daysBetween = (from, to) => (toTime(to) - toTime(from)) / DAY;

const dayIndex = (date) => new Date(toTime(date)).getUTCDay();

export const isSunday = (date) => dayIndex(date) === 0;

export const weekday = (date) => (language === 'en'
  ? new Date(toTime(date)).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })
  : '일월화수목금토'[dayIndex(date)]);

function englishRange(view, date, base) {
  const { from, to } = view === 'month' ? { from: date, to: date } : viewRange(view, date);
  const otherYear = [from, to].some((d) => d.slice(0, 4) !== base.slice(0, 4));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: view === 'month' ? undefined : 'numeric',
    weekday: view === 'day' ? 'short' : undefined,
    year: view === 'month' || otherYear ? 'numeric' : undefined,
  }).formatRange(toTime(from), toTime(to));
}

/**
 * 이전·다음으로 옮긴 날짜. 월은 항상 1일이다.
 * @param {'month' | 'week' | 'day'} view  @returns {string | null} 연도 범위를 벗어나면 null
 */
export function shiftDate(view, date, n) {
  if (view !== 'month') return addDays(date, view === 'week' ? n * 7 : n);
  const months = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + n;
  const year = Math.floor(months / 12);
  if (year < 1000 || year > 9999) return null;
  return `${year}-${String((months % 12) + 1).padStart(2, '0')}-01`;
}

/** 뷰에 보이는 첫 날짜와 마지막 날짜. 연도 범위를 벗어난 날짜가 끼면 null */
export function viewRange(view, date) {
  if (view === 'day') return { from: date, to: date };
  let first = date;
  let last = date;
  if (view === 'month') {
    first = shiftDate('month', date, 0);
    const next = shiftDate('month', date, 1);
    if (next === null) return null; // 9999-12-31은 금요일이라 다음 해가 낀다
    last = addDays(next, -1);
  }
  const from = addDays(first, -dayIndex(first));
  const to = addDays(last, 6 - dayIndex(last));
  return from && to && { from, to };
}

/** 도구 줄의 기간. base와 다른 해가 끼면 연도를 붙인다 */
export function formatRange(view, date, base = today()) {
  if (language === 'en') return englishRange(view, date, base);
  const parts = (value) => value.split('-').map(Number);
  const [year, month, day] = parts(date);
  if (view === 'month') return `${year}년 ${month}월`;
  const thisYear = Number(base.slice(0, 4));
  if (view === 'day') {
    return `${year === thisYear ? '' : `${year}년 `}${month}월 ${day}일 (${weekday(date)})`;
  }
  const { from, to } = viewRange('week', date);
  const [y1, m1, d1] = parts(from);
  const [y2, m2, d2] = parts(to);
  const start = `${y1 === thisYear && y2 === thisYear ? '' : `${y1}년 `}${m1}월 ${d1}`;
  if (m1 === m2) return `${start}~${d2}일`;
  return `${start}일~${y1 === y2 ? '' : `${y2}년 `}${m2}월 ${d2}일`;
}

/** 목록의 기간. end가 null이면 끝이 없다 */
export function formatPeriod(start, end, base = today()) {
  const from = formatDate(start, base);
  if (end === null) return `${from}~`;
  return start === end ? from : `${from}~${formatDate(end, base)}`;
}

export const formatTimes = (start, end) => (start === null ? t('종일') : `${start}~${end}`);

/** W-05 조회의 기간 */
export function formatFullPeriod({ startDate, endDate, startTime, endTime }) {
  if (startDate === endDate) return `${startDate} ${formatTimes(startTime, endTime)}`;
  if (startTime === null) return `${startDate}~${endDate} ${t('종일')}`;
  return `${startDate} ${startTime}~${endDate} ${endTime}`;
}
