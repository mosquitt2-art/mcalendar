import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  koreaNow, isDate, isTime, addDays, daysBetween, addMonths, monthsBetween, minutesBetween, addMinutes,
} from '../../src/domain/dates.js';

test('뉴욕 시간대에서도 한국 날짜와 시각이다', () => {
  assert.equal(new Date(2027, 0, 1).getTimezoneOffset(), 300);
  const at = (iso) => koreaNow(new Date(iso));
  assert.deepEqual(at('2027-01-12T15:00:00Z'), { date: '2027-01-13', time: '00:00' });
  assert.deepEqual(at('2027-01-12T14:59:59Z'), { date: '2027-01-12', time: '23:59' });
  assert.deepEqual(at('2027-01-13T01:00:30Z'), { date: '2027-01-13', time: '10:00' });
  assert.deepEqual(at('2026-12-31T15:00:00Z'), { date: '2027-01-01', time: '00:00' });
});

test('isDate', () => {
  for (const v of ['2027-01-15', '2028-02-29', '2000-02-29', '1000-01-01', '9999-12-31']) {
    assert.equal(isDate(v), true, v);
  }
  for (const v of ['2027-02-30', '2027-02-29', '2100-02-29', '2027-04-31', '2027-13-01', '2027-00-10',
    '2027-01-00', '2027-2-3', '0999-01-01', '2027-01-15T00:00', '2027-01-15 ', '10000-01-01', '',
    20270101, null, undefined, ['2027-01-15']]) {
    assert.equal(isDate(v), false, String(v));
  }
});

test('isTime', () => {
  for (const v of ['00:00', '09:00', '23:59']) assert.equal(isTime(v), true, v);
  for (const v of ['24:00', '23:60', '9:00', '10:00:00', '', ' 10:00', 1000, null, undefined, ['10:00']]) {
    assert.equal(isTime(v), false, String(v));
  }
});

test('addDays와 daysBetween', () => {
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2100-02-28', 1), '2100-03-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2027-03-13', 1), '2027-03-14'); // 뉴욕 서머타임 시작
  assert.equal(addDays('9999-12-31', 1), null);
  assert.equal(addDays('1000-01-01', -1), null);
  assert.equal(daysBetween('2027-01-10', '2027-01-12'), 2);
  assert.equal(daysBetween('2027-01-12', '2027-01-10'), -2);
  assert.equal(daysBetween('2027-03-13', '2027-03-15'), 2);
  assert.equal(daysBetween('2028-01-01', '2029-01-01'), 366);
});

test('addMonths는 없는 날짜를 말일로 한다(A-04)', () => {
  assert.equal(addMonths('2027-01-31', 1, 31), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1, 31), '2028-02-29');
  assert.equal(addMonths('2100-01-31', 1, 31), '2100-02-28');
  assert.equal(addMonths('2000-01-31', 1, 31), '2000-02-29');
  assert.equal(addMonths('2027-01-31', 3, 31), '2027-04-30');
  assert.equal(addMonths('2027-01-20', -1, 5), '2026-12-05');
  assert.equal(addMonths('2027-02-28', 0, 31), '2027-02-28');
  assert.equal(addMonths('9999-12-01', 1, 1), null);
  assert.equal(addMonths('1000-01-15', -1, 1), null);
});

test('monthsBetween은 일을 보지 않는다', () => {
  assert.equal(monthsBetween('2027-01-31', '2027-02-01'), 1);
  assert.equal(monthsBetween('2027-03-01', '2026-12-31'), -3);
  assert.equal(monthsBetween('2027-01-01', '2027-01-31'), 0);
});

test('minutesBetween과 addMinutes', () => {
  assert.equal(minutesBetween('2027-01-15', '22:00', '2027-01-16', '02:00'), 240);
  assert.equal(minutesBetween('2027-01-15', '10:00', '2027-01-15', '10:00'), 0);
  assert.equal(minutesBetween('2027-03-13', '00:00', '2027-03-15', '00:00'), 2880);
  assert.deepEqual(addMinutes('2027-01-15', '22:00', 240), { date: '2027-01-16', time: '02:00' });
  assert.deepEqual(addMinutes('2027-01-15', '22:00', 0), { date: '2027-01-15', time: '22:00' });
  assert.equal(addMinutes('9999-12-31', '23:59', 1), null);
});
