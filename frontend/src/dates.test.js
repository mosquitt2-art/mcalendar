import { test } from 'node:test';
import assert from 'node:assert/strict';
import { today, addDays, formatDate } from './dates.js';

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
