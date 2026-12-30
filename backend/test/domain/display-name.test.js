import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, ownDisplayName, displayNames } from '../../src/domain/display-name.js';

const TODAY = '2027-01-13';

test('만 나이는 생일 당일에 늘어난다', () => {
  assert.equal(ageOn('1997-05-10', TODAY), 29);
  assert.equal(ageOn('1994-03-15', TODAY), 32);
  assert.equal(ageOn('1994-03-15', '2027-03-14'), 32);
  assert.equal(ageOn('1994-03-15', '2027-03-15'), 33);
  assert.equal(ageOn('1994-12-31', '2027-12-30'), 32);
});

test('2월 29일생은 평년에 3월 1일부터 는다', () => {
  assert.equal(ageOn('2000-02-29', '2027-02-28'), 26);
  assert.equal(ageOn('2000-02-29', '2027-03-01'), 27);
  assert.equal(ageOn('2000-02-29', '2028-02-28'), 27);
  assert.equal(ageOn('2000-02-29', '2028-02-29'), 28);
});

test('자신의 표시 이름', () => assert.equal(ownDisplayName('이서연'), '이서연(나)'));

const user = (id, name, birthDate, loginId) => ({ id, name, birthDate, loginId });
const minsu = user(2, '김민수', '1994-03-15', 'minsu');

test('기본 표시 이름', () => {
  assert.deepEqual(displayNames([minsu], TODAY), new Map([[2, '김민수(32)']]));
  assert.deepEqual(displayNames([], TODAY), new Map());
});

test('이름만 같고 나이가 다르면 식별자가 없다', () => {
  assert.deepEqual(displayNames([minsu, user(3, '김민수', '1990-01-01', 'ms2')], TODAY),
    new Map([[2, '김민수(32)'], [3, '김민수(37)']]));
});

test('이름과 만 나이가 같으면 생년월일이 달라도 두 명 모두 식별자가 붙는다', () => {
  assert.deepEqual(displayNames(
    [minsu, user(3, '김민수', '1994-06-01', 'ms2'), user(4, '박지훈', '1994-03-15', 'jh')], TODAY,
  ), new Map([[2, '김민수(32) minsu'], [3, '김민수(32) ms2'], [4, '박지훈(32)']]));
});

test('같은 사람이 여러 번 있어도 한 사람이다', () => {
  assert.deepEqual(displayNames([minsu, { ...minsu }], TODAY), new Map([[2, '김민수(32)']]));
});

test('나이는 오늘 기준으로 비교한다', () => {
  const other = user(3, '김민수', '1994-01-20', 'ms2');
  assert.equal(displayNames([minsu, other], '2026-02-01').get(2), '김민수(31)');
  assert.equal(displayNames([minsu, other], TODAY).get(2), '김민수(32) minsu');
});
