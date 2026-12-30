import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConflictError, InputError, NotFoundError, UnauthenticatedError } from '../../src/domain/errors.js';
import {
  validateSignup, validateCategoryName, validateNewSchedule, validateScheduleUpdate,
  validateShareRequest, validateScheduleQuery, validateOccurrenceQuery,
} from '../../src/domain/validation.js';

const TODAY = '2027-01-13';
const signup = (o) => validateSignup(
  { loginId: 'seoyeon', password: '12345678', name: '이서연', birthDate: '1997-05-10', ...o }, TODAY,
);
const base = {
  title: '치과', startDate: '2027-01-15', endDate: '2027-01-15', startTime: '14:00', endTime: '15:00',
  categoryId: 2, repeatType: 'none', repeatUntil: null,
};
const create = (o) => validateNewSchedule({ ...base, ...o });
const update = (o) => validateScheduleUpdate({ ...base, isCompleted: false, ...o });
const share = (o) => validateShareRequest({ loginId: 'minsu', message: '일정 공유', ...o });
const category = (name) => validateCategoryName({ name });

function rejects(fn, fields) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof InputError, `InputError가 아님: ${error}`);
    assert.deepEqual(error.fields, fields);
    return true;
  });
}
const all = (names) => Object.fromEntries(names.map((n) => [n, 'required']));

test('오류 클래스', () => {
  for (const [Class, fields] of [[InputError, {}], [NotFoundError], [ConflictError, {}], [UnauthenticatedError]]) {
    const error = new Class();
    assert.ok(error instanceof Error);
    assert.equal(error.name, Class.name);
    assert.deepEqual(error.fields ?? {}, fields ?? {});
  }
  assert.deepEqual(new ConflictError({ name: 'category_name_taken' }).fields, { name: 'category_name_taken' });
});

test('올바른 입력은 정리된 새 객체를 돌려주고 모르는 필드는 버린다', () => {
  assert.deepEqual(signup({ name: ' 이서연 ', admin: true }),
    { loginId: 'seoyeon', password: '12345678', name: '이서연', birthDate: '1997-05-10' });
  const input = { ...base, title: ' 치과 ', ownerId: 9, isCompleted: true };
  const result = validateNewSchedule(input);
  assert.deepEqual(result, base);
  assert.notEqual(result, input);
  assert.equal(input.title, ' 치과 ');
  assert.deepEqual(update({ isCompleted: true, id: 1 }), { ...base, isCompleted: true });
  assert.deepEqual(share({ message: '  이유  ' }), { loginId: 'minsu', message: '이유' });
  assert.deepEqual(category(' 업무 '), { name: '업무' });
});

test('길이 경계', () => {
  signup({ password: 'a'.repeat(8) });
  rejects(() => signup({ password: 'a'.repeat(7) }), { password: 'password_too_short' });
  signup({ loginId: 'a'.repeat(50) });
  rejects(() => signup({ loginId: 'a'.repeat(51) }), { loginId: 'login_id_too_long' });
  signup({ name: '가'.repeat(50) });
  rejects(() => signup({ name: '가'.repeat(51) }), { name: 'user_name_too_long' });
  category('가'.repeat(20));
  rejects(() => category('가'.repeat(21)), { name: 'category_name_too_long' });
  create({ title: '가'.repeat(100) });
  rejects(() => create({ title: '가'.repeat(101) }), { title: 'title_too_long' });
  rejects(() => share({ message: '' }), { message: 'required' });
  share({ message: '가' });
  share({ message: '가'.repeat(200) });
  rejects(() => share({ message: '가'.repeat(201) }), { message: 'message_too_long' });
});

test('이모지 하나는 한 글자다(N-11)', () => {
  create({ title: '😀'.repeat(100) });
  rejects(() => create({ title: '😀'.repeat(101) }), { title: 'title_too_long' });
  category('😀'.repeat(20));
  signup({ name: '😀'.repeat(50) });
  share({ message: '😀'.repeat(200) });
  signup({ loginId: '😀'.repeat(50) });
  signup({ password: '😀'.repeat(8) });
  rejects(() => signup({ password: '😀'.repeat(7) }), { password: 'password_too_short' });
});

test('앞뒤 공백을 지운 뒤 검사하고, 비밀번호의 공백은 유지한다', () => {
  create({ title: `  ${'가'.repeat(100)}  ` });
  rejects(() => create({ title: '   ' }), { title: 'required' });
  rejects(() => category('   '), { name: 'required' });
  rejects(() => signup({ name: '   ' }), { name: 'required' });
  rejects(() => share({ message: '   ' }), { message: 'required' });
  assert.equal(signup({ password: '  123456  ' }).password, '  123456  ');
  assert.equal(signup({ password: '        ' }).password, '        ');
});

test('로그인 식별자의 공백', () => {
  for (const loginId of [' ', 'a b', ' ab', 'ab ', 'a\tb', 'a\nb', 'a　b']) {
    rejects(() => signup({ loginId }), { loginId: 'login_id_has_space' });
  }
  assert.equal(signup({ loginId: 'Kim' }).loginId, 'Kim');
  rejects(() => signup({ loginId: ' '.padEnd(51, 'a') }), { loginId: 'login_id_has_space' });
  // 공유 요청은 공백과 길이를 보지 않는다
  assert.equal(share({ loginId: 'a b' }).loginId, 'a b');
  assert.equal(share({ loginId: 'a'.repeat(51) }).loginId, 'a'.repeat(51));
});

test('생년월일은 오늘보다 앞이어야 한다', () => {
  signup({ birthDate: '2027-01-12' });
  rejects(() => signup({ birthDate: TODAY }), { birthDate: 'birth_date_not_past' });
  rejects(() => signup({ birthDate: '2027-01-14' }), { birthDate: 'birth_date_not_past' });
  rejects(() => signup({ birthDate: '2027-02-30' }), { birthDate: 'invalid_format' });
});

test('생략, null, 빈 문자열', () => {
  for (const value of [undefined, null, '']) {
    for (const field of ['loginId', 'password', 'name', 'birthDate']) {
      rejects(() => signup({ [field]: value }), { [field]: 'required' });
    }
    rejects(() => category(value), { name: 'required' });
    for (const field of ['loginId', 'message']) rejects(() => share({ [field]: value }), { [field]: 'required' });
    for (const field of ['title', 'startDate', 'endDate', 'repeatType']) {
      rejects(() => create({ [field]: value }), { [field]: 'required' });
      rejects(() => update({ [field]: value }), { [field]: 'required' });
    }
    for (const field of ['categoryId', 'isCompleted']) {
      rejects(() => update({ [field]: value }), { [field]: 'required' });
    }
  }
});

test('startTime, endTime, repeatUntil은 생략만 required이고 빈 문자열은 형식 오류다', () => {
  for (const field of ['startTime', 'endTime', 'repeatUntil']) {
    rejects(() => create({ [field]: undefined }), { [field]: 'required' });
    rejects(() => create({ [field]: '' }), { [field]: 'invalid_format' });
  }
  assert.equal(create({ startTime: null, endTime: null }).startTime, null);
  assert.equal(create({ repeatType: 'daily', repeatUntil: null }).repeatUntil, null);
});

test('categoryId', () => {
  const noCategory = { ...base };
  delete noCategory.categoryId;
  assert.equal(validateNewSchedule(noCategory).categoryId, null);
  for (const value of [null, '', '2', 1.5, true]) {
    rejects(() => create({ categoryId: value }), { categoryId: 'invalid_format' });
  }
  for (const value of ['2', 1.5, true]) {
    rejects(() => update({ categoryId: value }), { categoryId: 'invalid_format' });
  }
  assert.equal(create({ categoryId: 2147483647 }).categoryId, 2147483647);
  for (const value of [0, -1, 2147483648]) {
    assert.throws(() => create({ categoryId: value }), NotFoundError);
    assert.throws(() => update({ categoryId: value }), NotFoundError);
  }
  rejects(() => create({ categoryId: 2147483648, title: '' }), { title: 'required' });
});

test('형식이 틀린 값', () => {
  for (const value of [1, true, {}, ['a'], 'a\0b']) {
    rejects(() => create({ title: value }), { title: 'invalid_format' });
    rejects(() => category(value), { name: 'invalid_format' });
    rejects(() => share({ message: value }), { message: 'invalid_format' });
    rejects(() => share({ loginId: value }), { loginId: 'invalid_format' });
    rejects(() => signup({ loginId: value }), { loginId: 'invalid_format' });
    rejects(() => signup({ name: value }), { name: 'invalid_format' });
  }
  rejects(() => signup({ password: 12345678 }), { password: 'invalid_format' });
  rejects(() => create({ startDate: '2027-02-30' }), { startDate: 'invalid_format' });
  rejects(() => create({ endDate: 20270115 }), { endDate: 'invalid_format' });
  rejects(() => create({ endTime: '24:00' }), { endTime: 'invalid_format' });
  rejects(() => create({ repeatType: 'hourly' }), { repeatType: 'invalid_format' });
  rejects(() => update({ isCompleted: 'true' }), { isCompleted: 'invalid_format' });
});

test('시간은 둘 다 넣거나 둘 다 비운다', () => {
  rejects(() => create({ endTime: null }), { endTime: 'time_pair_required' });
  rejects(() => create({ startTime: null }), { startTime: 'time_pair_required' });
});

test('종료는 시작보다 빠를 수 없고 같은 시각은 된다', () => {
  rejects(() => create({ endDate: '2027-01-14' }), { endDate: 'end_before_start' });
  rejects(() => create({ endTime: '13:59' }), { endTime: 'end_before_start' });
  create({ endTime: '14:00' });
  create({ endDate: '2027-01-16', endTime: '01:00' });
});

test('반복 종료일', () => {
  rejects(() => create({ repeatType: 'daily', repeatUntil: '2027-01-14' }),
    { repeatUntil: 'repeat_until_before_start' });
  assert.equal(create({ repeatType: 'daily', repeatUntil: '2027-01-15' }).repeatUntil, '2027-01-15');
  assert.equal(create({ repeatUntil: '2026-01-01' }).repeatUntil, null);
  assert.equal(create({ repeatUntil: '2027-12-31' }).repeatUntil, null);
  rejects(() => create({ repeatUntil: 'abc' }), { repeatUntil: 'invalid_format' });
});

test('22:00~다음 날 02:00 매일 반복은 되고 3일은 안 된다(A-16)', () => {
  create({ repeatType: 'daily', endDate: '2027-01-16', startTime: '22:00', endTime: '02:00' });
  for (const times of [{}, { startTime: null, endTime: null }]) {
    rejects(() => create({ repeatType: 'daily', endDate: '2027-01-17', ...times }),
      { repeatType: 'daily_too_long' });
  }
});

// [유형, 종일 마지막 날, 종일 초과, 시간 일정의 한도 종료일]. 시작은 2027-01-01
const limits = [
  ['daily', '2027-01-01', '2027-01-02', '2027-01-02'],
  ['weekly', '2027-01-07', '2027-01-08', '2027-01-08'],
  ['monthly', '2027-01-28', '2027-01-29', '2027-01-29'],
  ['yearly', '2027-12-31', '2028-01-01', '2028-01-01'],
];
for (const [repeatType, ok, over, timedEnd] of limits) {
  test(`${repeatType} 반복 길이 경계`, () => {
    const s = { repeatType, startDate: '2027-01-01' };
    const allDay = { ...s, startTime: null, endTime: null };
    create({ ...allDay, endDate: ok });
    rejects(() => create({ ...allDay, endDate: over }), { repeatType: `${repeatType}_too_long` });
    const timed = { ...s, endDate: timedEnd, startTime: '10:00' };
    create({ ...timed, endTime: '10:00' });
    rejects(() => create({ ...timed, endTime: '10:01' }), { repeatType: `${repeatType}_too_long` });
    rejects(() => update({ ...allDay, endDate: over }), { repeatType: `${repeatType}_too_long` });
  });
}

test('반복이 없으면 길이 제한이 없다', () => {
  create({ startDate: '2027-01-01', endDate: '2030-01-01' });
});

test('길이 검사는 날짜, 시간, 반복 유형에 오류가 없을 때만 한다', () => {
  rejects(() => create({ repeatType: 'daily', endDate: '2027-01-20', endTime: null }),
    { endTime: 'time_pair_required' });
  rejects(() => create({ repeatType: 'daily', endDate: '2027-01-20', title: '' }),
    { title: 'required', repeatType: 'daily_too_long' });
});

test('틀린 입력란을 한 번에 돌려준다', () => {
  rejects(() => validateSignup({}, TODAY), all(['loginId', 'password', 'name', 'birthDate']));
  const scheduleRequired = ['title', 'startDate', 'endDate', 'startTime', 'endTime', 'repeatType', 'repeatUntil'];
  rejects(() => validateNewSchedule({}), all(scheduleRequired));
  rejects(() => validateScheduleUpdate({}), all([...scheduleRequired, 'categoryId', 'isCompleted']));
  rejects(() => validateShareRequest({}), all(['loginId', 'message']));
  rejects(() => create({ startTime: '10:00', endDate: '2027-01-14', endTime: null }),
    { endTime: 'time_pair_required', endDate: 'end_before_start' });
});

test('기간 필터 외 쿼리의 기본값과 변환', () => {
  assert.deepEqual(validateScheduleQuery({}),
    { userIds: [], categoryIds: [], progress: [], from: null, to: null, sort: 'start_date' });
  assert.deepEqual(validateScheduleQuery({
    userIds: '1', categoryIds: ['2', '-3', '99999999999'], progress: ['overdue', 'completed'],
    from: '2027-01-13', to: '2027-01-13', sort: 'owner', extra: 'x',
  }), {
    userIds: [1], categoryIds: [2, -3, 99999999999], progress: ['overdue', 'completed'],
    from: '2027-01-13', to: '2027-01-13', sort: 'owner',
  });
  assert.deepEqual(validateScheduleQuery({ progress: 'in_progress' }).progress, ['in_progress']);
  assert.deepEqual(validateScheduleQuery({ progress: 'not_started' }).progress, ['not_started']);
  for (const sort of ['start_date', 'end_date', 'owner', 'category', 'progress']) {
    assert.equal(validateScheduleQuery({ sort }).sort, sort);
  }
  // 목록에는 42일 제한이 없다
  validateScheduleQuery({ from: '2027-01-01', to: '2028-01-01' });
  assert.equal(validateScheduleQuery({ from: '2027-01-01' }).to, null);
});

test('목록 쿼리의 거부', () => {
  const q = (query) => () => validateScheduleQuery(query);
  for (const field of ['userIds', 'categoryIds']) {
    for (const value of ['abc', '', '1.5', ['1', 'a']]) rejects(q({ [field]: value }), { [field]: 'invalid_format' });
  }
  rejects(q({ progress: 'done' }), { progress: 'invalid_format' });
  rejects(q({ progress: ['overdue', 'done'] }), { progress: 'invalid_format' });
  for (const sort of ['title', '', ['owner', 'owner']]) rejects(q({ sort }), { sort: 'invalid_format' });
  for (const field of ['from', 'to']) {
    for (const value of ['', '2027-02-30', ['2027-01-01', '2027-01-02']]) {
      rejects(q({ [field]: value }), { [field]: 'invalid_format' });
    }
  }
  rejects(q({ from: '2027-01-14', to: '2027-01-13' }), { to: 'period_end_before_start' });
  rejects(q({ userIds: 'abc', sort: 'x' }), { userIds: 'invalid_format', sort: 'invalid_format' });
});

test('회차 쿼리', () => {
  const q = (query) => () => validateOccurrenceQuery(query);
  const period = { from: '2027-01-01', to: '2027-02-11' };
  assert.deepEqual(validateOccurrenceQuery(period), { userIds: [], categoryIds: [], ...period });
  assert.deepEqual(validateOccurrenceQuery({ ...period, userIds: ['1', '2'], categoryIds: '3' }),
    { userIds: [1, 2], categoryIds: [3], ...period });
  validateOccurrenceQuery({ from: '2027-01-01', to: '2027-01-01' });
  rejects(q({ ...period, to: '2027-02-12' }), { to: 'period_too_long' });
  rejects(q({ from: '2027-01-02', to: '2027-01-01' }), { to: 'period_end_before_start' });
  rejects(q({}), { from: 'required', to: 'required' });
  rejects(q({ from: '', to: '' }), { from: 'required', to: 'required' });
  rejects(q({ from: ['2027-01-01'], to: '2027-13-01' }), { from: 'invalid_format', to: 'invalid_format' });
  rejects(q({ ...period, userIds: 'abc' }), { userIds: 'invalid_format' });
});
