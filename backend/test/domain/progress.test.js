import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scheduleProgress } from '../../src/domain/progress.js';

const schedule = (o) => ({
  id: 1, ownerId: 1, categoryId: 1, title: '일정', endDate: o.startDate, startTime: null, endTime: null,
  repeatType: 'none', repeatDay: null, repeatMonth: null, repeatUntil: null, isCompleted: false, ...o,
});
const at = (date, time) => ({ date, time });
const meeting = schedule({
  startDate: '2027-01-04', startTime: '10:00', endTime: '11:00', repeatType: 'weekly', repeatUntil: '2027-01-25',
});
const report = schedule({ startDate: '2027-01-10', endDate: '2027-01-12' });
const rent = schedule({ startDate: '2027-01-31', repeatType: 'monthly', repeatDay: 31 });

const boundaries = [
  [meeting, at('2027-01-04', '09:59'), 'not_started'],
  [meeting, at('2027-01-04', '10:00'), 'in_progress'],
  [meeting, at('2027-01-25', '23:59'), 'in_progress'],
  [meeting, at('2027-01-26', '00:00'), 'overdue'],
  [report, at('2027-01-09', '23:59'), 'not_started'],
  [report, at('2027-01-10', '00:00'), 'in_progress'],
  [report, at('2027-01-12', '23:59'), 'in_progress'],
  [report, at('2027-01-13', '00:00'), 'overdue'],
  [rent, at('2027-01-30', '23:59'), 'not_started'],
  [rent, at('2127-01-13', '10:00'), 'in_progress'],
];
boundaries.forEach(([s, now, expected]) => {
  test(`${s.startDate} ${s.repeatType} @ ${now.date} ${now.time} -> ${expected}`, () => {
    assert.equal(scheduleProgress(s, now), expected);
    assert.equal(scheduleProgress({ ...s, isCompleted: true }, now), 'completed');
  });
});

test('종료시간이 지나도 종료일자 당일은 진행 중이다', () => {
  const s = schedule({ startDate: '2027-01-13', startTime: '08:00', endTime: '09:00' });
  assert.equal(scheduleProgress(s, at('2027-01-13', '10:00')), 'in_progress');
});

test('시나리오 1장의 7건', () => {
  const now = at('2027-01-13', '10:00');
  const rows = [
    [meeting, 'in_progress'],
    [report, 'overdue'],
    [schedule({ startDate: '2027-01-15', startTime: '14:00', endTime: '15:00' }), 'not_started'],
    [rent, 'not_started'],
    [schedule({ startDate: '2027-01-14', startTime: '13:00', endTime: '14:00' }), 'not_started'],
    [schedule({ startDate: '2027-01-16', endDate: '2027-01-17' }), 'not_started'],
    [schedule({ startDate: '2027-01-18' }), 'not_started'],
  ];
  assert.deepEqual(rows.map(([s]) => scheduleProgress(s, now)), rows.map(([, p]) => p));
});
