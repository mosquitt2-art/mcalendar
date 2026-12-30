import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  occurrencesBetween, overlapsPeriod, lastEndDate, repeatBasis, moveSchedule,
} from '../../src/domain/recurrence.js';
import { ConflictError, InputError } from '../../src/domain/errors.js';

// 얼려서 함수가 인자를 바꾸면 실패하게 한다
function schedule(o) {
  return Object.freeze({
    id: 1, ownerId: 1, categoryId: 1, title: '일정', startDate: '2027-01-15', endDate: o.startDate ?? '2027-01-15',
    startTime: null, endTime: null, repeatType: 'none', repeatDay: null, repeatMonth: null,
    repeatUntil: null, isCompleted: false, ...o,
  });
}
const monthly = (startDate, repeatDay, o) => schedule({ startDate, repeatType: 'monthly', repeatDay, ...o });
const yearly = (startDate, repeatDay, repeatMonth, o) =>
  schedule({ startDate, repeatType: 'yearly', repeatDay, repeatMonth, ...o });
const starts = (s, from, to) => occurrencesBetween(s, from, to).map((o) => o.startDate);

const meeting = schedule({
  startDate: '2027-01-04', startTime: '10:00', endTime: '11:00', repeatType: 'weekly', repeatUntil: '2027-01-25',
});
const rent = monthly('2027-01-31', 31);

test('팀 회의는 4회다', () => {
  assert.deepEqual(occurrencesBetween(meeting, '2027-01-01', '2027-01-31'),
    ['04', '11', '18', '25'].map((d) => ({ startDate: `2027-01-${d}`, endDate: `2027-01-${d}` })));
});

test('팀 회의의 기간 겹침과 마지막 종료일자', () => {
  assert.equal(overlapsPeriod(meeting, '2027-01-13', '2027-01-20'), true);
  assert.equal(overlapsPeriod(meeting, '2027-01-13', '2027-01-17'), false);
  assert.equal(overlapsPeriod(meeting, '2027-01-26', null), false);
  assert.equal(overlapsPeriod(meeting, null, '2027-01-03'), false);
  assert.equal(overlapsPeriod(meeting, null, '2027-01-04'), true);
  assert.equal(overlapsPeriod(meeting, '2027-01-25', null), true);
  assert.equal(overlapsPeriod(meeting, null, null), true);
  assert.equal(lastEndDate(meeting), '2027-01-25');
  assert.equal(lastEndDate(schedule({ ...meeting, repeatUntil: '2027-01-24' })), '2027-01-18');
});

test('31일에 시작한 매월 반복은 말일로 당긴다', () => {
  assert.deepEqual(starts(rent, '2027-01-01', '2027-05-31'),
    ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  assert.deepEqual(starts(monthly('2027-02-28', 31), '2027-02-01', '2027-04-30'),
    ['2027-02-28', '2027-03-31', '2027-04-30']);
});

test('끝없는 반복을 먼 미래의 한 달로 조회', () => {
  assert.deepEqual(starts(rent, '2127-02-01', '2127-02-28'), ['2127-02-28']);
  assert.equal(lastEndDate(rent), null);
  assert.equal(overlapsPeriod(rent, '2127-02-01', null), true);
});

test('2월 29일 매년 반복', () => {
  const leap = yearly('2028-02-29', 29, 2);
  assert.deepEqual(starts(leap, '2029-01-01', '2029-12-31'), ['2029-02-28']);
  assert.deepEqual(starts(leap, '2032-01-01', '2032-12-31'), ['2032-02-29']);
});

test('조회 기간 전에 시작한 회차를 포함하고 잘라 내지 않는다', () => {
  const long = monthly('2027-01-20', 20, { endDate: '2027-02-10' });
  assert.deepEqual(occurrencesBetween(long, '2027-03-01', '2027-03-01'),
    [{ startDate: '2027-02-20', endDate: '2027-03-13' }]);
  const year = yearly('2027-01-01', 1, 1, { endDate: '2027-12-31' });
  assert.deepEqual(occurrencesBetween(year, '2029-06-01', '2029-06-01'),
    [{ startDate: '2029-01-01', endDate: '2029-12-31' }]);
  const night = schedule({
    startDate: '2027-01-01', endDate: '2027-01-02', startTime: '22:00', endTime: '02:00',
    repeatType: 'daily', repeatUntil: '2027-01-03',
  });
  assert.deepEqual(occurrencesBetween(night, '2027-01-04', '2027-01-04'),
    [{ startDate: '2027-01-03', endDate: '2027-01-04' }]);
  assert.equal(lastEndDate(night), '2027-01-04');
  const week = schedule({ startDate: '2027-01-04', endDate: '2027-01-06', repeatType: 'weekly' });
  assert.deepEqual(occurrencesBetween(week, '2027-01-13', '2027-01-13'),
    [{ startDate: '2027-01-11', endDate: '2027-01-13' }]);
});

test('반복이 없는 일정', () => {
  const report = schedule({ startDate: '2027-01-10', endDate: '2027-01-12' });
  assert.equal(occurrencesBetween(report, '2027-01-12', '2027-01-20').length, 1);
  assert.equal(occurrencesBetween(report, '2027-01-13', '2027-01-20').length, 0);
  assert.equal(occurrencesBetween(report, '2027-01-01', '2027-01-09').length, 0);
  assert.equal(overlapsPeriod(report, '2027-01-12', '2027-01-20'), true);
  assert.equal(overlapsPeriod(report, '2027-01-13', null), false);
  assert.equal(overlapsPeriod(report, null, '2027-01-10'), true);
  assert.equal(lastEndDate(report), '2027-01-12');
});

test('반복 종료일까지 시작하는 회차만 발생한다(A-03)', () => {
  const s = monthly('2027-01-31', 31, { repeatUntil: '2027-04-29' });
  assert.deepEqual(starts(s, '2027-01-01', '2027-12-31'), ['2027-01-31', '2027-02-28', '2027-03-31']);
  assert.equal(lastEndDate(s), '2027-03-31');
  const y = yearly('2027-03-01', 1, 3, { repeatUntil: '2029-02-28' });
  assert.equal(lastEndDate(y), '2028-03-01');
  const d = schedule({ startDate: '2027-01-01', repeatType: 'daily', repeatUntil: '2027-01-10' });
  assert.equal(lastEndDate(d), '2027-01-10');
  assert.equal(starts(d, '2027-01-01', '2027-12-31').length, 10);
});

test('9999년을 넘는 종료일자는 9999-12-31이고 회차는 만들지 않는다', () => {
  const d = schedule({ startDate: '9999-12-30', endDate: '9999-12-31', repeatType: 'daily', repeatUntil: '9999-12-31' });
  assert.deepEqual(occurrencesBetween(d, '9999-12-31', '9999-12-31'), [
    { startDate: '9999-12-30', endDate: '9999-12-31' },
    { startDate: '9999-12-31', endDate: '9999-12-31' },
  ]);
  assert.equal(lastEndDate(d), '9999-12-31');
  assert.deepEqual(starts(monthly('9999-11-15', 15), '9999-12-01', '9999-12-31'), ['9999-12-15']);
});

test('아주 넓은 기간의 겹침 확인은 바로 끝난다(L-08)', () => {
  const daily = schedule({ startDate: '1000-01-01', repeatType: 'daily' });
  const started = performance.now();
  for (let i = 0; i < 20; i += 1) {
    assert.equal(overlapsPeriod(daily, '1000-01-01', '9999-12-31'), true);
    assert.equal(overlapsPeriod(daily, '9999-01-01', null), true);
  }
  assert.ok(performance.now() - started < 500);
});

const basisRows = [
  ['등록 1/31 매월', ['2027-01-31', 'monthly'], null, [31, null]],
  ['등록 2028-02-29 매년', ['2028-02-29', 'yearly'], null, [29, 2]],
  ['등록 매일', ['2027-01-31', 'daily'], null, [null, null]],
  ['등록 매주', ['2027-01-31', 'weekly'], null, [null, null]],
  ['등록 없음', ['2027-01-31', 'none'], null, [null, null]],
  ['시작과 유형이 그대로', ['2027-02-28', 'monthly'], monthly('2027-02-28', 31), [31, null]],
  ['유형을 매년으로', ['2027-02-28', 'yearly'], monthly('2027-02-28', 31), [28, 2]],
  ['시작일자 변경', ['2027-02-05', 'monthly'], monthly('2027-01-31', 31), [5, null]],
  ['유형을 매주로', ['2027-01-31', 'weekly'], monthly('2027-01-31', 31), [null, null]],
];
for (const [label, [startDate, repeatType], previous, [repeatDay, repeatMonth]] of basisRows) {
  test(`반복 기준일: ${label}`, () => {
    assert.deepEqual(repeatBasis({ startDate, repeatType }, previous), { repeatDay, repeatMonth });
  });
}

test('2/28 매월(기준 31)을 매년으로 바꾸면 윤년에도 2/28이다', () => {
  const basis = repeatBasis({ startDate: '2027-02-28', repeatType: 'yearly' }, monthly('2027-02-28', 31));
  const changed = schedule({ startDate: '2027-02-28', repeatType: 'yearly', ...basis });
  assert.deepEqual(starts(changed, '2028-01-01', '2028-12-31'), ['2028-02-28']);
});

const at = (startDate, startTime = null) => ({ startDate, startTime });
const move = (s, occurrence, to, first = at(s.startDate, s.startTime)) =>
  moveSchedule(s, { occurrenceStart: occurrence, newStart: to, firstStart: first });
const result = (startDate, endDate, o) => ({
  startDate, endDate, startTime: null, endTime: null, repeatDay: null, repeatMonth: null, repeatUntil: null, ...o,
});
const current = (s) => result(s.startDate, s.endDate, {
  startTime: s.startTime, endTime: s.endTime, repeatDay: s.repeatDay, repeatMonth: s.repeatMonth,
  repeatUntil: s.repeatUntil,
});
const times = (startTime, endTime) => ({ startTime, endTime });

test('1/10~12의 11일을 15일에 놓으면 1/14~16', () => {
  const s = schedule({ startDate: '2027-01-10', endDate: '2027-01-12' });
  assert.deepEqual(move(s, at('2027-01-10'), at('2027-01-14')), result('2027-01-14', '2027-01-16'));
});

test('팀 회의 1/18 회차를 1/20에 놓으면 수요일 4회', () => {
  const moved = move(meeting, at('2027-01-18', '10:00'), at('2027-01-20', '10:00'));
  assert.deepEqual(moved,
    result('2027-01-06', '2027-01-06', { ...times('10:00', '11:00'), repeatUntil: '2027-01-27' }));
  assert.deepEqual(starts(schedule({ ...meeting, ...moved }), '2027-01-01', '2027-02-28'),
    ['2027-01-06', '2027-01-13', '2027-01-20', '2027-01-27']);
});

test('매일 반복을 앞으로 옮기면 반복 종료일도 옮긴다', () => {
  const s = schedule({ startDate: '2027-01-01', repeatType: 'daily', repeatUntil: '2027-01-10' });
  assert.deepEqual(move(s, at('2027-01-05'), at('2027-01-03')),
    result('2026-12-30', '2026-12-30', { repeatUntil: '2027-01-08' }));
});

const timed = (startDate, startTime, endDate, endTime) => schedule({ startDate, startTime, endDate, endTime });
const timedRows = [
  ['치과', timed('2027-01-15', '14:00', '2027-01-15', '15:00'), ['2027-01-14', '16:00'],
    ['2027-01-14', '16:00', '2027-01-14', '17:00']],
  ['자정 넘김', timed('2027-01-15', '22:00', '2027-01-16', '02:00'), ['2027-01-16', '00:00'],
    ['2027-01-16', '00:00', '2027-01-16', '04:00']],
  ['시간만 늦춰 자정을 넘김', timed('2027-01-15', '14:00', '2027-01-15', '15:00'), ['2027-01-15', '23:30'],
    ['2027-01-15', '23:30', '2027-01-16', '00:30']],
  ['24시간 이상은 종일 줄에서', timed('2027-01-19', '10:00', '2027-01-21', '15:00'), ['2027-01-20', '10:00'],
    ['2027-01-20', '10:00', '2027-01-22', '15:00']],
  ['24시간 이상은 다른 시간을 무시', timed('2027-01-19', '10:00', '2027-01-21', '15:00'), ['2027-01-20', '13:00'],
    ['2027-01-20', '10:00', '2027-01-22', '15:00']],
  ['딱 24시간도 시간을 무시', timed('2027-01-15', '10:00', '2027-01-16', '10:00'), ['2027-01-16', '13:00'],
    ['2027-01-16', '10:00', '2027-01-17', '10:00']],
  ['24시간 이상은 시간만 옮기면 그대로', timed('2027-01-15', '10:00', '2027-01-16', '10:00'), ['2027-01-15', '13:00'],
    ['2027-01-15', '10:00', '2027-01-16', '10:00']],
  ['23시간 59분은 시간이 바뀜', timed('2027-01-15', '10:00', '2027-01-16', '09:59'), ['2027-01-15', '13:00'],
    ['2027-01-15', '13:00', '2027-01-16', '12:59']],
];
for (const [label, s, [date, time], [sd, st, ed, et]] of timedRows) {
  test(`시간 일정 이동: ${label}`, () => {
    assert.deepEqual(move(s, at(s.startDate, s.startTime), at(date, time)), result(sd, ed, times(st, et)));
  });
}

test('종일 일정은 시간 위치에 놓아도 종일이다', () => {
  const s = schedule({ startDate: '2027-01-15' });
  assert.deepEqual(move(s, at('2027-01-15'), at('2027-01-16', '14:00')), result('2027-01-16', '2027-01-16'));
  assert.deepEqual(move(s, at('2027-01-15'), at('2027-01-15', '14:00')), result('2027-01-15', '2027-01-15'));
});

// [이름, 일정, 옮긴 회차, 새 시작, 결과 시작, 기준일, 기준월, 반복 종료일, 회차 수]
const basisMoves = [
  ['끝없음', monthly('2027-01-20', 20), '2027-02-20', '2027-03-05', '2027-02-05', 5, null, null],
  ['종료일 있음', monthly('2027-01-20', 20, { repeatUntil: '2027-04-30' }),
    '2027-02-20', '2027-03-05', '2027-02-05', 5, null, '2027-05-05', 4],
  ['31일 기준', monthly('2027-01-31', 31, { repeatUntil: '2027-04-30' }),
    '2027-02-28', '2027-03-01', '2027-02-01', 1, null, '2027-05-01', 4],
  ['말일로', monthly('2027-02-20', 20, { repeatUntil: '2027-04-20' }),
    '2027-03-20', '2027-03-31', '2027-02-28', 31, null, '2027-04-30', 3],
  ['당겨진 회차를 다른 날로', rent, '2027-02-28', '2027-03-05', '2027-02-05', 5, null, null],
  ['매년 2/29', yearly('2028-02-29', 29, 2), '2029-02-28', '2029-03-01', '2028-03-01', 1, 3, null],
  ['매년 종료일 있음', yearly('2027-12-20', 20, 12, { repeatUntil: '2029-12-31' }),
    '2028-12-20', '2029-01-10', '2028-01-10', 10, 1, '2030-01-10', 3],
];
for (const [label, s, occurrence, to, startDate, repeatDay, repeatMonth, repeatUntil, count] of basisMoves) {
  test(`매월·매년 이동: ${label}`, () => {
    const moved = move(s, at(occurrence), at(to));
    assert.deepEqual(moved, result(startDate, startDate, { repeatDay, repeatMonth, repeatUntil }));
    if (count) {
      assert.equal(starts(schedule({ ...s, ...moved }), '2027-01-01', '2035-12-31').length, count);
    }
  });
}

test('제자리와 시간만 옮기기는 기준일과 반복 종료일을 바꾸지 않는다', () => {
  const s = monthly('2027-01-31', 31, times('10:00', '11:00'));
  const occurrence = at('2027-02-28', '10:00');
  assert.deepEqual(move(s, occurrence, occurrence), current(s));
  assert.deepEqual(move(s, occurrence, at('2027-02-28', '13:00')), { ...current(s), ...times('13:00', '14:00') });
  const until = monthly('2027-01-20', 20, { ...times('10:00', '11:00'), repeatUntil: '2027-04-30' });
  assert.deepEqual(move(until, at('2027-02-20', '10:00'), at('2027-02-20', '13:00')),
    { ...current(until), ...times('13:00', '14:00') });
  assert.deepEqual(move(meeting, at('2027-01-18', '10:00'), at('2027-01-18', '10:00')), current(meeting));
});

const conflicts = [
  ['회차가 아닌 날', at('2027-01-19', '10:00'), at('2027-01-20', '10:00')],
  ['회차가 아닌 날에 제자리', at('2027-01-19', '10:00'), at('2027-01-19', '10:00')],
  ['반복 종료 뒤', at('2027-02-01', '10:00'), at('2027-02-02', '10:00')],
  ['회차의 시간이 다름', at('2027-01-18', '09:00'), at('2027-01-20', '10:00')],
  ['첫 시작 날짜가 다름', at('2027-01-18', '10:00'), at('2027-01-20', '10:00'), at('2027-01-05', '10:00')],
  ['첫 시작 시간이 없음', at('2027-01-18', '10:00'), at('2027-01-20', '10:00'), at('2027-01-04')],
  ['첫 시작이 다른데 제자리', at('2027-01-18', '10:00'), at('2027-01-18', '10:00'), at('2027-01-04', '09:00')],
];
for (const [label, occurrence, to, first] of conflicts) {
  test(`이동 거부: ${label}`, () => {
    assert.throws(() => move(meeting, occurrence, to, first), (error) => {
      assert.ok(error instanceof ConflictError, String(error));
      assert.deepEqual(error.fields, {});
      return true;
    });
  });
}

test('회차 중간 날짜는 회차의 시작이 아니다', () => {
  const s = schedule({ startDate: '2027-01-10', endDate: '2027-01-12' });
  assert.throws(() => move(s, at('2027-01-11'), at('2027-01-15')), ConflictError);
});

test('결과가 네 자리 연도를 벗어나면 InputError', () => {
  const outOfRange = (fn) => assert.throws(fn, (error) => {
    assert.ok(error instanceof InputError, String(error));
    assert.deepEqual(error.fields, {});
    return true;
  });
  const late = schedule({ startDate: '9999-12-29', endDate: '9999-12-30' });
  outOfRange(() => move(late, at('9999-12-29'), at('9999-12-31')));
  const early = schedule({ startDate: '1000-01-01', repeatType: 'daily' });
  outOfRange(() => move(early, at('1000-01-02'), at('1000-01-01')));
  const repeating = schedule({ startDate: '9999-12-01', repeatType: 'weekly', repeatUntil: '9999-12-29' });
  outOfRange(() => move(repeating, at('9999-12-01'), at('9999-12-05')));
  const night = timed('9999-12-31', '10:00', '9999-12-31', '12:00');
  outOfRange(() => move(night, at('9999-12-31', '10:00'), at('9999-12-31', '23:00')));
});
