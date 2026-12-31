import { addDays, daysBetween } from '../dates.js';

// 회차는 /api/occurrences의 항목이다. 분은 0시부터 세고, 열은 0부터 센다.
const DAY = 1440;
const MIN_LENGTH = 25; // 최소 높이 20px

export const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** @returns {string[][]} 7일씩 나눈 날짜 */
export function toWeeks(from, to) {
  return Array.from({ length: (daysBetween(from, to) + 1) / 7 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(from, week * 7 + day)));
}

/** 그날과 겹치는 회차. 종일, 전날부터 이어진 것, 시작시간 순 */
export function onDate(occurrences, date) {
  const key = ({ startDate, startTime }) => {
    if (startTime === null) return '';
    return startDate < date ? '00:00' : startTime;
  };
  return occurrences
    .filter((o) => o.startDate <= date && o.endDate >= date)
    .sort((a, b) => Number(key(a) > key(b)) - Number(key(a) < key(b)));
}

/** 시간이 있는 회차의 길이(분) */
export const durationMinutes = ({ startDate, startTime, endDate, endTime }) =>
  daysBetween(startDate, endDate) * DAY + toMinutes(endTime) - toMinutes(startTime);

/** 종일이거나 24시간 이상이면 `종일` 줄에 놓는다 */
export const inAllDayRow = (occurrence) =>
  occurrence.startTime === null || durationMinutes(occurrence) >= DAY;

/** 비어 있는 가장 작은 번호 */
const firstFree = (used) => {
  let n = 0;
  while (used.has(n)) n += 1;
  return n;
};

/**
 * 여러 날 막대의 줄 배치. 하루에 max건을 넘으면 max - 1건만 두고 나머지는 센다.
 * @returns {{ bars: { occurrence, lane, startCol, endCol, isStart, isEnd }[], more: { col, lane, count }[] }}
 */
export function layoutBars(days, occurrences, max = Infinity) {
  const last = days.length - 1;
  const byPosition = (a, b) =>
    a.startCol - b.startCol || b.endCol - b.startCol - (a.endCol - a.startCol) || a.order - b.order;

  const items = occurrences
    .map((occurrence, order) => ({
      occurrence,
      order,
      startCol: Math.max(0, daysBetween(days[0], occurrence.startDate)),
      endCol: Math.min(last, daysBetween(days[0], occurrence.endDate)),
    }))
    .filter(({ startCol, endCol }) => startCol <= endCol)
    .sort(byPosition);

  const segments = [];
  const more = [];
  days.forEach((_, col) => {
    const covering = items.filter((item) => item.startCol <= col && col <= item.endCol);
    const visible = covering.length > max ? covering.slice(0, max - 1) : covering;
    if (visible.length < covering.length) more.push({ col, count: covering.length - visible.length });
    for (const { occurrence, order } of visible) {
      const open = segments.find((s) => s.occurrence === occurrence && s.endCol === col - 1);
      if (open) open.endCol = col;
      else segments.push({ occurrence, order, startCol: col, endCol: col });
    }
  });

  const used = days.map(() => new Set());
  const bars = segments.sort(byPosition).map(({ occurrence, startCol, endCol }) => {
    // 시작 열 순서로 놓으므로 시작 열이 비어 있으면 끝까지 비어 있다
    const lane = firstFree(used[startCol]);
    for (let col = startCol; col <= endCol; col += 1) used[col].add(lane);
    return {
      occurrence, lane, startCol, endCol,
      isStart: days[startCol] === occurrence.startDate,
      isEnd: days[endCol] === occurrence.endDate,
    };
  });
  return { bars, more: more.map(({ col, count }) => ({ col, lane: firstFree(used[col]), count })) };
}

/**
 * 하루의 시간 칸 배치. 겹치면 나란히 놓고, maxColumns를 넘으면 첫 열만 두고 나머지는 센다.
 * @returns {{ blocks: { occurrence, top, bottom, column, columns }[], more: { top, bottom, count }[] }}
 */
export function layoutDay(date, occurrences, maxColumns = Infinity) {
  const items = occurrences
    .filter((o) => !inAllDayRow(o) && o.startDate <= date && o.endDate >= date)
    // 전날 시작해 0시에 끝나는 일정은 그날에 그릴 것이 없다
    .filter((o) => !(o.startDate < date && o.endDate === date && o.endTime === '00:00'))
    .map((occurrence) => {
      const start = occurrence.startDate < date ? 0 : toMinutes(occurrence.startTime);
      const end = occurrence.endDate > date ? DAY : toMinutes(occurrence.endTime);
      const top = Math.min(start, DAY - MIN_LENGTH);
      return { occurrence, top, bottom: Math.max(end, top + MIN_LENGTH) };
    })
    .sort((a, b) => a.top - b.top);

  const groups = [];
  for (const item of items) {
    let group = groups.at(-1);
    if (!group || item.top >= group.bottom) {
      group = { bottom: 0, items: [] };
      groups.push(group);
    }
    const column = firstFree(new Set(
      group.items.filter((other) => other.bottom > item.top).map((other) => other.column)));
    group.items.push({ ...item, column });
    group.bottom = Math.max(group.bottom, item.bottom);
  }

  const blocks = [];
  const more = [];
  for (const { items: group } of groups) {
    const columns = Math.max(...group.map(({ column }) => column)) + 1;
    if (columns <= maxColumns) {
      blocks.push(...group.map((item) => ({ ...item, columns })));
      continue;
    }
    blocks.push(...group.filter(({ column }) => column === 0).map((item) => ({ ...item, columns: 2 })));
    const hidden = group.filter(({ column }) => column > 0);
    more.push({
      top: Math.min(...hidden.map(({ top }) => top)),
      bottom: Math.max(...hidden.map(({ bottom }) => bottom)),
      count: hidden.length,
    });
  }
  return { blocks, more };
}

/**
 * 끌어 놓은 회차의 새 시작(A-05, A-17). 옮길 수 없으면 null.
 * @param grab @param drop {{ date: string, minutes: number | null } | null} 월뷰와 `종일` 줄은 minutes가 null
 */
export function dropStart(occurrence, grab, drop) {
  if (drop === null) return null;
  const { startDate, startTime } = occurrence;
  const days = daysBetween(grab.date, drop.date);
  if (grab.minutes === null) {
    const moved = addDays(startDate, days);
    return moved && { startDate: moved, startTime };
  }
  if (drop.minutes === null) return null;
  const start = Math.round(
    (toMinutes(startTime) + days * DAY + drop.minutes - grab.minutes) / 15) * 15;
  const movedDays = Math.floor(start / DAY);
  const moved = addDays(startDate, movedDays);
  const minutes = start - movedDays * DAY;
  const pad = (n) => String(n).padStart(2, '0');
  return moved && { startDate: moved, startTime: `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}` };
}
