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

/** @returns {string | null} 연도 범위를 벗어나면 null */
export function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + days * DAY);
  const year = t.getUTCFullYear();
  if (!(year >= 1000 && year <= 9999)) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${year}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** base와 연도가 같으면 연도를 뺀다 */
export const formatDate = (date, base = today()) =>
  date.slice(0, 4) === base.slice(0, 4) ? date.slice(5) : date;
