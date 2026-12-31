import { test } from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import en from './en.js';

const store = new Map([['language', 'en']]);
let reloads = 0;
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
});
globalThis.location = { reload: () => { reloads += 1; } };

// 저장된 언어를 읽는 시점이 import라서 저장소를 만든 뒤에 불러온다
const { changeLanguage, language, t } = await import('./i18n.js');
const { PROGRESS_LABELS, categoryLabel, ownName } = await import('./labels.js');
const { formatFullPeriod, formatRange, formatTimes, isSunday, weekday } = await import('./dates.js');

test('저장된 언어로 시작하고, 바꾸면 저장한 뒤 다시 불러온다', () => {
  assert.equal(language, 'en');
  changeLanguage('ko');
  assert.equal(store.get('language'), 'ko');
  assert.equal(reloads, 1);
});

test('저장된 값이 없거나 모르는 언어이면 한국어다', async () => {
  for (const [i, saved] of [undefined, 'fr', 'toString'].entries()) {
    store.set('language', saved);
    const fresh = await import(`./i18n.js?${i}`);
    assert.equal(fresh.language, 'ko');
    assert.equal(fresh.t('저장'), '저장');
  }
});

test('t는 값을 넣어 옮기고, 사전에 없는 문구는 그대로 둔다', () => {
  assert.equal(t("'{title}' 일정을 삭제할까요?", { title: '$& {title}' }), "Delete '$& {title}'?");
  assert.equal(t('사전에 없는 문구'), '사전에 없는 문구');
  assert.equal(t(''), '');
  assert.equal(t('toString'), 'toString');
});

test('화면 코드의 모든 문구가 사전에 있고, 값의 이름이 같다', () => {
  const keys = globSync('src/**/*.{js,jsx}').filter((file) => !file.endsWith('.test.js')).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/\bt\((?:'([^'\n]*)'|"([^"\n]*)")/g)].map((m) => m[1] ?? m[2]));
  assert.ok(keys.length > 100);
  assert.deepEqual(keys.filter((key) => !Object.hasOwn(en, key)), []);
  const names = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [ko, text] of Object.entries(en)) {
    assert.deepEqual(names(text), names(ko), ko);
    assert.doesNotMatch(text, /[가-힣]/);
  }
});

test('영어로 옮기지 않은 화면 문구가 없다', () => {
  const left = globSync('src/**/*.jsx').flatMap((file) => readFileSync(file, 'utf8')
    .replace(/\/\*.*?\*\/|(?<!:)\/\/[^\n]*|\blog\('[^']*'|\bt\((?:'[^'\n]*'|"[^"\n]*")/gs, '')
    .split('\n').filter((line) => /[가-힣]/.test(line)).map((line) => `${file}: ${line.trim()}`));
  assert.deepEqual(left.filter((line) => !line.includes('언어 / Language')), []);
});

test('이름과 카테고리', () => {
  assert.equal(PROGRESS_LABELS.overdue, 'Overdue');
  assert.equal(categoryLabel('기본'), 'Default');
  assert.equal(categoryLabel('업무'), '업무');
  assert.equal(ownName('이서연(나)'), '이서연(me)');
  assert.equal(ownName('(나)이서연'), '(나)이서연');
});

test('날짜와 시간', () => {
  // ICU는 구간 기호 앞뒤에 얇은 공백을 넣는다
  const range = (...args) => formatRange(...args, '2027-01-13').replace(/\s/g, ' ');
  assert.equal(range('month', '2027-01-01'), 'Jan 2027');
  assert.equal(range('week', '2027-01-13'), 'Jan 10 – 16');
  assert.equal(range('week', '2027-02-01'), 'Jan 31 – Feb 6');
  assert.equal(range('week', '2028-01-10'), 'Jan 9 – 15, 2028');
  assert.equal(range('week', '2026-12-31'), 'Dec 27, 2026 – Jan 2, 2027');
  assert.equal(range('day', '2027-01-15'), 'Fri, Jan 15');
  assert.equal(range('day', '2028-01-15'), 'Sat, Jan 15, 2028');
  assert.equal(weekday('2027-01-10'), 'Sun');
  assert.equal(isSunday('2027-01-10'), true);
  assert.equal(isSunday('2027-01-11'), false);
  assert.equal(formatTimes(null, null), 'All day');
  assert.equal(formatFullPeriod({ startDate: '2027-01-10', endDate: '2027-01-12', startTime: null, endTime: null }), '2027-01-10~2027-01-12 All day');
});
