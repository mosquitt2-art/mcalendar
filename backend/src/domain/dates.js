// 날짜는 'YYYY-MM-DD', 시간은 'HH:MM' 문자열. 연도는 1000~9999만 다룬다. 계산은 UTC로만 한다(N-01).
const DAY = 86_400_000;

const toMs = (date, time = '00:00') => {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return Date.UTC(y, m - 1, d, h, min);
};

const toDate = (ms) => {
  const t = new Date(ms);
  const year = t.getUTCFullYear();
  if (!(year >= 1000 && year <= 9999)) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${year}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};

const korea = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Seoul', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** @param {Date} now  @returns {{ date: string, time: string }} 한국 시간 */
export function koreaNow(now) {
  const p = Object.fromEntries(korea.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export const isDate = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && toDate(toMs(value)) === value;

export const isTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export const addDays = (date, days) => toDate(toMs(date) + days * DAY);

export const daysBetween = (from, to) => (toMs(to) - toMs(from)) / DAY;

/** date의 달에서 months만큼 옮긴 달의 day일. 그 달에 없으면 말일 */
export function addMonths(date, months, day) {
  const [y, m] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return toDate(Date.UTC(y, m - 1 + months, Math.min(day, lastDay)));
}

export function monthsBetween(from, to) {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + tm - fm;
}

export const minutesBetween = (startDate, startTime, endDate, endTime) =>
  (toMs(endDate, endTime) - toMs(startDate, startTime)) / 60_000;

export function addMinutes(date, time, minutes) {
  const ms = toMs(date, time) + minutes * 60_000;
  const result = toDate(ms);
  if (!result) return null;
  const t = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return { date: result, time: `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}` };
}
