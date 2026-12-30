// BE-09: 일정 이동(A-05, A-17, A-22). S-05. 기대값은 be02-05-plan.md 4.3의 표다
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './helper.js';

const app = await startApp();
after(() => app.close());

const NOT_FOUND = { message: '이미 변경된 내용입니다. 새로 불러왔습니다.' };
const CHANGED = NOT_FOUND;
const INVALID = { message: '입력 내용을 확인하세요.' };

let seq = 0;
const newUser = () => app.addUser(`mov${++seq}`, '이서연', '1997-05-10');
const row = async (id) => (await app.db.query('SELECT * FROM schedules WHERE id = $1', [id]))[0];
// '2027-01-15 14:00' 또는 '2027-01-15'(종일)
const point = (text) => {
  const [startDate, startTime = null] = text.split(' ');
  return { startDate, startTime };
};
const move = (user, id, occurrence, next, first) => user.api('POST', `/api/schedules/${id}/move`,
  { occurrenceStart: point(occurrence), newStart: point(next), firstStart: point(first) });
const ok = (res) => assert.equal(res.status, 204, JSON.stringify(res.body));
const is = (res, status, body) => assert.deepEqual({ status: res.status, body: res.body }, { status, body });

const span = (startDate, endDate = startDate, startTime = null, endTime = null) =>
  ({ startDate, endDate, startTime, endTime });
const repeat = (repeatType, repeatDay = null, repeatUntil = null, repeatMonth = null) =>
  ({ repeatType, repeatDay, repeatMonth, repeatUntil });
const shape = (r) => ({ ...span(r.startDate, r.endDate, r.startTime, r.endTime),
  ...repeat(r.repeatType, r.repeatDay, r.repeatUntil, r.repeatMonth) });

const team = { ...span('2027-01-04', '2027-01-04', '10:00', '11:00'), ...repeat('weekly', null, '2027-01-25') };
const dentist = { ...span('2027-01-15', '2027-01-15', '14:00', '15:00'), ...repeat('none') };
const none = repeat('none');

// [이름, 이전, 옮긴 회차, 새 시작, 결과]
const CASES = [
  ['종일 3일의 중간을 잡아 옮김 (S-05 4단계)', { ...span('2027-01-10', '2027-01-12'), ...none },
    '2027-01-10', '2027-01-14', { ...span('2027-01-14', '2027-01-16'), ...none }],
  ['매주 회차를 수요일로 (S-05 6단계)', team, '2027-01-18 10:00', '2027-01-20 10:00',
    { ...team, startDate: '2027-01-06', endDate: '2027-01-06', repeatUntil: '2027-01-27' }],
  ['매일 반복을 앞으로, 해를 넘김', { ...span('2027-01-01'), ...repeat('daily', null, '2027-01-10') },
    '2027-01-05', '2027-01-03', { ...span('2026-12-30'), ...repeat('daily', null, '2027-01-08') }],
  ['치과를 14일 16시에 (S-05 7단계)', dentist, '2027-01-15 14:00', '2027-01-14 16:00',
    { ...span('2027-01-14', '2027-01-14', '16:00', '17:00'), ...none }],
  ['자정을 넘는 일정', { ...span('2027-01-15', '2027-01-16', '22:00', '02:00'), ...none },
    '2027-01-15 22:00', '2027-01-16 00:00', { ...span('2027-01-16', '2027-01-16', '00:00', '04:00'), ...none }],
  ['옮긴 뒤 자정을 넘음', dentist, '2027-01-15 14:00', '2027-01-15 23:30',
    { ...span('2027-01-15', '2027-01-16', '23:30', '00:30'), ...none }],
  ['24시간 이상은 날짜만', { ...span('2027-01-19', '2027-01-21', '10:00', '15:00'), ...none },
    '2027-01-19 10:00', '2027-01-20 10:00', { ...span('2027-01-20', '2027-01-22', '10:00', '15:00'), ...none }],
  ['24시간 이상에 다른 시간이 와도 시간 유지', { ...span('2027-01-19', '2027-01-21', '10:00', '15:00'), ...none },
    '2027-01-19 10:00', '2027-01-20 13:00', { ...span('2027-01-20', '2027-01-22', '10:00', '15:00'), ...none }],
  ['딱 24시간도 시간 유지', { ...span('2027-01-15', '2027-01-16', '10:00', '10:00'), ...none },
    '2027-01-15 10:00', '2027-01-16 13:00', { ...span('2027-01-16', '2027-01-17', '10:00', '10:00'), ...none }],
  ['매월, 종료일 없음', { ...span('2027-01-20'), ...repeat('monthly', 20) }, '2027-02-20', '2027-03-05',
    { ...span('2027-02-05'), ...repeat('monthly', 5) }],
  ['매월, 종료일 있음(4회 유지)', { ...span('2027-01-20'), ...repeat('monthly', 20, '2027-04-30') },
    '2027-02-20', '2027-03-05', { ...span('2027-02-05'), ...repeat('monthly', 5, '2027-05-05') }],
  ['말일로 당겨진 회차', { ...span('2027-01-31'), ...repeat('monthly', 31, '2027-04-30') },
    '2027-02-28', '2027-03-01', { ...span('2027-02-01'), ...repeat('monthly', 1, '2027-05-01') }],
  ['첫 회차가 말일이 되어 기준일이 더 큼', { ...span('2027-02-20'), ...repeat('monthly', 20, '2027-04-20') },
    '2027-03-20', '2027-03-31', { ...span('2027-02-28'), ...repeat('monthly', 31, '2027-04-30') }],
  ['매년 2월 29일', { ...span('2028-02-29'), ...repeat('yearly', 29, null, 2) }, '2029-02-28', '2029-03-01',
    { ...span('2028-03-01'), ...repeat('yearly', 1, null, 3) }],
  ['매년, 해를 넘김(3회 유지)', { ...span('2027-12-20'), ...repeat('yearly', 20, '2029-12-31', 12) },
    '2028-12-20', '2029-01-10', { ...span('2028-01-10'), ...repeat('yearly', 10, '2030-01-10', 1) }],
  ['날짜는 그대로, 시간만', { ...span('2027-01-31', '2027-01-31', '10:00', '11:00'), ...repeat('monthly', 31) },
    '2027-02-28 10:00', '2027-02-28 13:00',
    { ...span('2027-01-31', '2027-01-31', '13:00', '14:00'), ...repeat('monthly', 31) }],
];

for (const [name, before, occurrence, next, expected] of CASES) {
  test(`이동: ${name}`, async () => {
    const a = await newUser();
    const id = await app.addSchedule(a, before);
    const first = [before.startDate, before.startTime].filter(Boolean).join(' ');
    ok(await move(a, id, occurrence, next, first));
    assert.deepEqual(shape(await row(id)), expected);
  });
}

test('S-05 6단계: 옮긴 뒤 캘린더에 1월 6, 13, 20, 27일의 4회가 보인다', async () => {
  const a = await newUser();
  const id = await app.addSchedule(a, team);
  ok(await move(a, id, '2027-01-18 10:00', '2027-01-20 10:00', '2027-01-04 10:00'));
  const res = await a.api('GET', '/api/occurrences?from=2027-01-01&to=2027-02-11');
  assert.deepEqual(res.body.map((o) => o.startDate),
    ['2027-01-06', '2027-01-13', '2027-01-20', '2027-01-27']);
});

test('제자리 이동은 두 번 다 204이고 행이 그대로다', async () => {
  const a = await newUser();
  const id = await app.addSchedule(a, { startDate: '2027-01-31', startTime: '10:00', endTime: '11:00',
    repeatType: 'monthly', repeatDay: 31 });
  const before = await row(id);
  for (let i = 0; i < 2; i += 1) {
    ok(await move(a, id, '2027-02-28 10:00', '2027-02-28 10:00', '2027-01-31 10:00'));
  }
  assert.deepEqual(await row(id), before);
});

const REJECTED = [
  ['회차가 아닌 날', team, '2027-01-19 10:00', '2027-01-20 10:00', '2027-01-04 10:00'],
  ['반복 종료 뒤의 날', team, '2027-02-01 10:00', '2027-02-02 10:00', '2027-01-04 10:00'],
  ['회차의 시간이 다름', team, '2027-01-18 09:00', '2027-01-20 10:00', '2027-01-04 10:00'],
  ['첫 회차의 날짜가 바뀜', team, '2027-01-18 10:00', '2027-01-20 10:00', '2027-01-05 10:00'],
  ['첫 회차의 시간이 바뀜', team, '2027-01-18 10:00', '2027-01-20 10:00', '2027-01-04 09:00'],
  ['제자리여도 첫 회차가 다르면 거부', team, '2027-01-18 10:00', '2027-01-18 10:00', '2027-01-05 10:00'],
  // 저장된 값은 시간이 있는데 요청은 종일(N-04의 null 비교)
  ['종일로 알고 보낸 시간 일정', team, '2027-01-18', '2027-01-20', '2027-01-04'],
  ['시간 일정으로 알고 보낸 종일', { startDate: '2027-01-15' }, '2027-01-15 10:00', '2027-01-16 10:00', '2027-01-15 10:00'],
  ['종일 일정의 날짜가 바뀜', { startDate: '2027-01-19' }, '2027-01-15', '2027-01-16', '2027-01-15'],
  ['S-05 다른 창에서 치과를 19일로 바꾼 뒤의 드래그', { ...dentist, startDate: '2027-01-19', endDate: '2027-01-19' },
    '2027-01-15 14:00', '2027-01-14 16:00', '2027-01-15 14:00'],
];
for (const [name, before, occurrence, next, first] of REJECTED) {
  test(`409: ${name}은 옮기지 않는다`, async () => {
    const a = await newUser();
    const id = await app.addSchedule(a, before);
    const saved = await row(id);
    is(await move(a, id, occurrence, next, first), 409, CHANGED);
    assert.deepEqual(await row(id), saved);
  });
}

test('차례로 두 번 보내면 204, 409이고 한 번만 옮겨진다', async () => {
  const a = await newUser();
  const id = await app.addSchedule(a, dentist);
  const send = () => move(a, id, '2027-01-15 14:00', '2027-01-16 14:00', '2027-01-15 14:00');
  ok(await send());
  is(await send(), 409, CHANGED);
  assert.equal((await row(id)).startDate, '2027-01-16');
});

test('동시에 두 번 보내도 하나만 204다', async () => {
  const a = await newUser();
  const id = await app.addSchedule(a, team);
  const send = () => move(a, id, '2027-01-18 10:00', '2027-01-20 10:00', '2027-01-04 10:00');
  const results = await app.race('schedules', [send, send]);
  assert.deepEqual(results.map((r) => r.status).sort(), [204, 409]);
  assert.deepEqual(results.find((r) => r.status === 409).body, CHANGED);
  assert.deepEqual(shape(await row(id)),
    { ...team, startDate: '2027-01-06', endDate: '2027-01-06', repeatUntil: '2027-01-27' });
});

test('읽은 뒤 종료일자만 바뀌어도 500이 없고 수정한 내용이 남는다', async () => {
  const a = await newUser();
  const id = await app.addSchedule(a, { startDate: '2027-01-15' });
  const [moved, updated] = await app.race('schedules', [
    () => move(a, id, '2027-01-15', '2027-01-20', '2027-01-15'),
    () => a.api('PUT', `/api/schedules/${id}`, { title: '일정', startDate: '2027-01-15', endDate: '2027-01-17',
      startTime: null, endTime: null, categoryId: a.defaultCategoryId, repeatType: 'none',
      repeatUntil: null, isCompleted: false }),
  ]);
  ok(updated);
  assert.ok([204, 409].includes(moved.status), JSON.stringify(moved));
  assert.deepEqual(shape(await row(id)), { ...span('2027-01-15', '2027-01-17'), ...none });
});

const good = () => ({ occurrenceStart: point('2027-01-15 14:00'), newStart: point('2027-01-16 14:00'),
  firstStart: point('2027-01-15 14:00') });
const BAD_BODIES = [
  ['본문이 빈 객체', () => ({})],
  ['occurrenceStart 생략', (b) => ({ ...b, occurrenceStart: undefined })],
  ['newStart 생략', (b) => ({ ...b, newStart: undefined })],
  ['firstStart null', (b) => ({ ...b, firstStart: null })],
  ['startTime 생략', (b) => ({ ...b, newStart: { startDate: '2027-01-16' } })],
  ['startDate 생략', (b) => ({ ...b, newStart: { startTime: '14:00' } })],
  ['시간이 일부만 null', (b) => ({ ...b, newStart: point('2027-01-16') })],
  ['없는 날짜', (b) => ({ ...b, newStart: point('2027-02-30 14:00') })],
  ['24:00', (b) => ({ ...b, newStart: point('2027-01-16 24:00') })],
];
for (const [name, change] of BAD_BODIES) {
  test(`400: ${name}은 fields 없이 거부하고 옮기지 않는다`, async () => {
    const a = await newUser();
    const id = await app.addSchedule(a, dentist);
    const saved = await row(id);
    is(await a.api('POST', `/api/schedules/${id}/move`, change(good())), 400, INVALID);
    assert.deepEqual(await row(id), saved);
  });
}

test('400: 결과가 9999년을 넘으면 옮기지 않는다', async () => {
  const a = await newUser();
  const id = await app.addSchedule(a, { startDate: '9999-12-29', endDate: '9999-12-30' });
  const saved = await row(id);
  is(await move(a, id, '9999-12-29', '9999-12-31', '9999-12-29'), 400, INVALID);
  assert.deepEqual(await row(id), saved);
});

test('404: 남의 일정은 공유받았어도 옮길 수 없다', async () => {
  const a = await newUser();
  const b = await newUser();
  const bWork = await app.addCategory(b, '업무');
  const shared = await app.addSchedule(b, { categoryId: bWork });
  const hidden = await app.addSchedule(b);
  await app.addShare(a, b, [bWork]);
  for (const id of [shared, hidden]) {
    const saved = await row(id);
    is(await move(a, id, '2027-01-15', '2027-01-16', '2027-01-15'), 404, NOT_FOUND);
    assert.deepEqual(await row(id), saved);
  }
  is(await move(a, 999999, '2027-01-15', '2027-01-16', '2027-01-15'), 404, NOT_FOUND);
});

test('이동 로그는 남고 제목은 없다', async () => {
  const a = await newUser();
  const id = await app.addSchedule(a, { title: '비밀-7f3a-제목' });
  app.logs.length = 0;
  ok(await move(a, id, '2027-01-15', '2027-01-16', '2027-01-15'));
  is(await move(a, id, '2027-01-15', '2027-01-16', '2027-01-15'), 409, CHANGED);
  const log = app.logs.join('\n');
  assert.ok(app.logs.includes(`[schedule] 이동 userId=${a.id} scheduleId=${id}`), log);
  assert.ok(!log.includes('비밀-7f3a'), log);
});
