import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterSchedules, sortSchedules } from '../../src/domain/filter-sort.js';

// 시나리오 1장. B는 '업무'만 A에게 공유 중이다
const A = 1;
const B = 2;
const [aDefault, aWork, aPrivate, aEmpty, bWork, bPrivate] = [1, 2, 3, 7, 5, 6];
const categories = Object.freeze([
  { id: aDefault, ownerId: A }, { id: aWork, ownerId: A }, { id: aPrivate, ownerId: A },
  { id: aEmpty, ownerId: A }, { id: bWork, ownerId: B },
]);
const item = (id, ownerId, categoryId, categoryName, title, startDate, o) => Object.freeze({
  id, ownerId, ownerName: ownerId === A ? '이서연' : '김민수', categoryId, categoryName, title,
  startDate, endDate: startDate, startTime: null, endTime: null, repeatType: 'none', repeatDay: null,
  repeatMonth: null, repeatUntil: null, isCompleted: false, lastEndDate: startDate, progress: 'not_started', ...o,
});
const meeting = item(1, A, aWork, '업무', '팀 회의', '2027-01-04', {
  startTime: '10:00', endTime: '11:00', repeatType: 'weekly', repeatUntil: '2027-01-25',
  lastEndDate: '2027-01-25', progress: 'in_progress',
});
const report = item(2, A, aWork, '업무', '분기 보고서', '2027-01-10', {
  endDate: '2027-01-12', lastEndDate: '2027-01-12', progress: 'overdue',
});
const dentist = item(3, A, aDefault, '기본', '치과', '2027-01-15', { startTime: '14:00', endTime: '15:00' });
const rent = item(4, A, aPrivate, '개인', '월세 납부', '2027-01-31', {
  repeatType: 'monthly', repeatDay: 31, lastEndDate: null,
});
const customer = item(5, B, bWork, '업무', '고객 미팅', '2027-01-14', { startTime: '13:00', endTime: '14:00' });
const mine = Object.freeze([rent, dentist, meeting, report]);
const visible = Object.freeze([rent, customer, dentist, meeting, report]);

const filter = (list, o) => filterSchedules(list, categories,
  { userIds: [], categoryIds: [], progress: [], from: null, to: null, ...o });
const titles = (list) => list.map((s) => s.title);
const same = (list, expected) => assert.deepEqual(titles(list).sort(), titles(expected).sort());

const aAll = [meeting, report, dentist, rent];
const s08 = [
  ['1 없음/없음', [], [], [...aAll, customer]],
  ['2 A', [A], [], aAll],
  ['3 B', [B], [], [customer]],
  ['4 A와 A의 업무', [A], [aWork], [meeting, report]],
  ['5 A의 업무', [], [aWork], [meeting, report, customer]],
  ['6 B와 A의 업무', [B], [aWork], [meeting, report, customer]],
];
for (const [label, userIds, categoryIds, expected] of s08) {
  test(`S-08 ${label}`, () => same(filter(visible, { userIds, categoryIds }), expected));
}

test('같은 종류의 필터는 OR다', () => {
  same(filter(visible, { categoryIds: [aWork, aDefault] }), [meeting, report, dentist, customer]);
  same(filter(visible, { userIds: [A, B] }), visible);
  same(filter(visible, { categoryIds: [aWork, bWork] }), [meeting, report, customer]);
});

test('볼 수 없는 카테고리와 사용자', () => {
  same(filter(visible, { categoryIds: [bPrivate, 999] }), visible);
  assert.deepEqual(filter(visible, { userIds: [999] }), []);
});

test("일정이 없는 A의 '빈 카테고리'만 고르면 A의 일정은 없고 B의 것은 남는다", () => {
  same(filter(visible, { categoryIds: [aEmpty] }), [customer]);
});

test('순서를 유지한 새 배열이다', () => {
  const result = filter(visible, {});
  assert.notEqual(result, visible);
  assert.deepEqual(result, [...visible]);
});

test('진행 상태, 기간, 사용자는 AND다', () => {
  same(filter(visible, { userIds: [A], progress: ['not_started'] }), [dentist, rent]);
  same(filter(visible, { from: '2027-01-14', to: '2027-01-14' }), [customer]);
  same(filter(visible, { progress: ['overdue'], from: '2027-01-13' }), []);
  same(filter(visible, { to: '2027-01-09' }), [meeting]);
});

const order = (list, sort) => titles(sortSchedules(list, sort));

test('S-04 1단계: 시작일자순', () => {
  assert.deepEqual(order(mine, 'start_date'), titles([meeting, report, dentist, rent]));
});
test('S-04 2, 3단계: 기간', () => {
  assert.deepEqual(order(filter(mine, { from: '2027-01-13', to: '2027-01-20' }), 'start_date'),
    titles([meeting, dentist]));
  assert.deepEqual(order(filter(mine, { from: '2027-01-12', to: '2027-01-20' }), 'start_date'),
    titles([meeting, report, dentist]));
});
test('S-04 4단계: 종료일자순, 끝없는 반복이 맨 뒤', () => {
  assert.deepEqual(order(mine, 'end_date'), titles([report, dentist, meeting, rent]));
});
test('S-04 5단계: 진행 상태순', () => {
  assert.deepEqual(order(mine, 'progress'), titles([report, meeting, dentist, rent]));
});
test('S-04 6단계: 카테고리순', () => {
  assert.deepEqual(order(mine, 'category'), titles([rent, dentist, meeting, report]));
});
test('S-04 7단계: 두 상태와 기간', () => {
  const picked = filter(mine, { progress: ['in_progress', 'not_started'], from: '2027-01-13', to: '2027-01-20' });
  assert.deepEqual(order(picked, 'start_date'), titles([meeting, dentist]));
});

test('완료는 진행 상태순의 맨 뒤다', () => {
  const done = item(9, A, aWork, '업무', '완료한 일', '2027-01-01', { isCompleted: true, progress: 'completed' });
  assert.deepEqual(order([done, rent, report, meeting], 'progress'), titles([report, meeting, rent, done]));
});

test('소유자순은 이름 가나다순이고, 이름이 같으면 시작일자순', () => {
  assert.deepEqual(order(visible, 'owner'), titles([customer, meeting, report, dentist, rent]));
  const twin = { ...customer, id: 8, ownerId: 3, ownerName: '이서연', title: '동명이인', startDate: '2027-01-11' };
  assert.deepEqual(order([dentist, twin, report], 'owner'), titles([report, twin, dentist]));
});

for (const sort of ['start_date', 'end_date', 'owner', 'category', 'progress']) {
  test(`${sort}: 값이 같으면 시작일자, 제목, id 순이고 시작시간은 보지 않는다`, () => {
    const tie = (id, title, startDate, startTime = null) =>
      item(id, A, aWork, '업무', title, startDate, { startTime, lastEndDate: '2027-02-28' });
    const list = Object.freeze([
      tie(4, '나', '2027-01-05'),
      tie(3, '가', '2027-01-05', '09:00'),
      tie(2, '가', '2027-01-05', '18:00'),
      tie(1, '다', '2027-01-06'),
      tie(5, '하', '2027-01-04'),
    ]);
    const result = sortSchedules(list, sort);
    assert.deepEqual(result.map((s) => s.id), [5, 2, 3, 4, 1]);
    assert.notEqual(result, list);
    assert.deepEqual(list.map((s) => s.id), [4, 3, 2, 1, 5]);
  });
}

test('문자열은 유니코드 순서가 아니라 ko 정렬이다', () => {
  const named = (id, name) => item(id, A, aWork, name, name, '2027-01-05', { ownerName: name });
  const list = [named(1, 'Banana'), named(2, 'apple')];
  for (const sort of ['owner', 'category', 'start_date']) {
    assert.deepEqual(order(list, sort), ['apple', 'Banana'], sort);
  }
});
