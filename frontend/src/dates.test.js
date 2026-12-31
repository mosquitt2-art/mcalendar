import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  today, addDays, formatDate, daysBetween, weekday, viewRange, shiftDate,
  formatRange, formatPeriod, formatTimes, formatFullPeriod,
} from './dates.js';

process.env.TZ = 'America/New_York';

test('뉴욕 시간대에서도 today는 한국 날짜다', () => {
  assert.equal(new Date(2027, 0, 1).getTimezoneOffset(), 300);
  assert.equal(today(new Date('2027-01-12T14:59:59Z')), '2027-01-12');
  assert.equal(today(new Date('2027-01-12T15:00:00Z')), '2027-01-13');
  assert.equal(today(new Date('2026-12-31T15:00:00Z')), '2027-01-01');
});

test('today는 인자가 없으면 지금을 쓴다', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-12T15:00:00Z') });
  assert.equal(today(), '2027-01-13');
});

test('addDays', () => {
  assert.equal(addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2028-02-29', 1), '2028-03-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2027-03-13', 1), '2027-03-14'); // 뉴욕 서머타임 시작
  assert.equal(addDays('2027-03-14', 1), '2027-03-15');
});

test('addDays는 1000~9999년 밖이면 null', () => {
  assert.equal(addDays('9999-12-30', 1), '9999-12-31');
  assert.equal(addDays('1000-01-02', -1), '1000-01-01');
  assert.equal(addDays('9999-12-31', 1), null);
  assert.equal(addDays('1000-01-01', -1), null);
});

test('formatDate는 연도가 다를 때만 연도를 보인다', () => {
  assert.equal(formatDate('2027-01-15', '2027-12-31'), '01-15');
  assert.equal(formatDate('2028-01-15', '2027-12-31'), '2028-01-15');
  assert.equal(formatDate('2026-12-31', '2027-01-01'), '2026-12-31');
});

test('formatDate의 기준은 한국의 오늘이다', (t) => {
  // 뉴욕은 2026년, 한국은 2027년인 순간
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-31T15:00:00Z') });
  assert.equal(formatDate('2027-01-15'), '01-15');
  assert.equal(formatDate('2026-12-31'), '2026-12-31');
});

test('daysBetween', () => {
  assert.equal(daysBetween('2027-01-10', '2027-01-12'), 2);
  assert.equal(daysBetween('2027-01-10', '2027-01-10'), 0);
  assert.equal(daysBetween('2027-01-12', '2027-01-10'), -2);
  assert.equal(daysBetween('2027-03-13', '2027-03-15'), 2); // 뉴욕 서머타임 시작
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2);
});

test('weekday', () => {
  const days = ['10', '11', '12', '13', '14', '15', '16'].map((d) => weekday(`2027-01-${d}`));
  assert.deepEqual(days, ['일', '월', '화', '수', '목', '금', '토']);
});

const range = (from, to) => ({ from, to });

test('viewRange: 월은 앞뒤 달을 채운 주, 주는 일요일부터, 일은 그날', () => {
  assert.deepEqual(viewRange('month', '2027-01-13'), range('2026-12-27', '2027-02-06'));
  assert.deepEqual(viewRange('month', '2027-02-15'), range('2027-01-31', '2027-03-06'));
  assert.deepEqual(viewRange('month', '2026-02-01'), range('2026-02-01', '2026-02-28'));
  assert.deepEqual(viewRange('week', '2027-01-13'), range('2027-01-10', '2027-01-16'));
  assert.deepEqual(viewRange('week', '2027-01-10'), range('2027-01-10', '2027-01-16'));
  assert.deepEqual(viewRange('week', '2027-01-16'), range('2027-01-10', '2027-01-16'));
  assert.deepEqual(viewRange('day', '2027-01-13'), range('2027-01-13', '2027-01-13'));
});

test('viewRange: 1000~9999년 밖의 날짜가 끼면 null', () => {
  assert.equal(viewRange('month', '1000-01-15'), null);
  assert.equal(viewRange('week', '1000-01-01'), null);
  assert.equal(viewRange('month', '9999-12-15'), null);
  assert.equal(viewRange('week', '9999-12-31'), null);
  assert.deepEqual(viewRange('day', '1000-01-01'), range('1000-01-01', '1000-01-01'));
  assert.deepEqual(viewRange('day', '9999-12-31'), range('9999-12-31', '9999-12-31'));
});

test('shiftDate', () => {
  assert.equal(shiftDate('month', '2027-01-31', 1), '2027-02-01');
  assert.equal(shiftDate('month', '2027-01-13', -1), '2026-12-01');
  assert.equal(shiftDate('month', '2027-12-15', 1), '2028-01-01');
  assert.equal(shiftDate('week', '2027-01-13', 1), '2027-01-20');
  assert.equal(shiftDate('week', '2027-01-03', -1), '2026-12-27');
  assert.equal(shiftDate('day', '2027-01-31', 1), '2027-02-01');
  assert.equal(shiftDate('day', '2027-01-01', -1), '2026-12-31');
});

test('shiftDate: 1000~9999년 밖이면 null', () => {
  for (const view of ['month', 'week', 'day']) {
    assert.equal(shiftDate(view, '9999-12-31', 1), null, view);
    assert.equal(shiftDate(view, '1000-01-01', -1), null, view);
  }
});

const base = '2027-01-13';

test('formatRange', () => {
  assert.equal(formatRange('month', '2027-01-13', base), '2027년 1월');
  assert.equal(formatRange('month', '2028-10-01', base), '2028년 10월');
  assert.equal(formatRange('week', '2027-01-13', base), '1월 10~16일');
  assert.equal(formatRange('week', '2027-02-03', base), '1월 31일~2월 6일');
  assert.equal(formatRange('day', '2027-01-15', base), '1월 15일 (금)');
});

test('formatRange: 다른 해가 끼면 연도를 붙인다', () => {
  assert.equal(formatRange('week', '2028-01-12', base), '2028년 1월 9~15일');
  assert.equal(formatRange('week', '2027-01-01', base), '2026년 12월 27일~2027년 1월 2일');
  assert.equal(formatRange('day', '2028-01-15', base), '2028년 1월 15일 (토)');
});

test('formatRange와 formatPeriod의 기준은 생략하면 오늘이다', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-12T15:00:00Z') });
  assert.equal(formatRange('day', '2027-01-15'), '1월 15일 (금)');
  assert.equal(formatPeriod('2027-01-15', '2027-01-15'), '01-15');
});

test('formatPeriod', () => {
  assert.equal(formatPeriod('2027-01-15', '2027-01-15', base), '01-15');
  assert.equal(formatPeriod('2027-01-04', '2027-01-25', base), '01-04~01-25');
  assert.equal(formatPeriod('2027-01-31', null, base), '01-31~');
  assert.equal(formatPeriod('2028-01-15', '2028-01-15', base), '2028-01-15');
  assert.equal(formatPeriod('2026-12-31', '2027-01-02', base), '2026-12-31~01-02');
});

test('formatTimes', () => {
  assert.equal(formatTimes(null, null), '종일');
  assert.equal(formatTimes('10:00', '11:00'), '10:00~11:00');
});

test('formatFullPeriod', () => {
  const s = (startDate, endDate, startTime = null, endTime = null) => ({ startDate, endDate, startTime, endTime });
  assert.equal(formatFullPeriod(s('2027-01-14', '2027-01-14', '13:00', '14:00')), '2027-01-14 13:00~14:00');
  assert.equal(
    formatFullPeriod(s('2027-01-14', '2027-01-15', '22:00', '02:00')),
    '2027-01-14 22:00~2027-01-15 02:00',
  );
  assert.equal(formatFullPeriod(s('2027-01-10', '2027-01-12')), '2027-01-10~2027-01-12 종일');
});
