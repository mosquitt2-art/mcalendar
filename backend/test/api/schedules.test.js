// BE-08: 일정 등록, 수정, 삭제, 완료. S-02, S-03
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './helper.js';

const app = await startApp();
after(() => app.close());

const NOT_FOUND = { message: '이미 변경된 내용입니다. 새로 불러왔습니다.' };
const INVALID = { message: '입력 내용을 확인하세요.' };

let seq = 0;
const newUser = () => app.addUser(`sch${++seq}`, '이서연', '1997-05-10');
const input = (over = {}) => ({
  title: '일정', startDate: '2027-01-15', endDate: '2027-01-15', startTime: null, endTime: null,
  repeatType: 'none', repeatUntil: null, ...over,
});
const rows = (user) => app.db.query('SELECT * FROM schedules WHERE owner_id = $1 ORDER BY id', [user.id]);
const row = async (id) => (await app.db.query('SELECT * FROM schedules WHERE id = $1', [id]))[0];
const ok = (res) => assert.equal(res.status, 204, JSON.stringify(res.body));
const is = (res, status, body) => assert.deepEqual({ status: res.status, body: res.body }, { status, body });
const create = async (user, over) => {
  ok(await user.api('POST', '/api/schedules', input(over)));
  return (await rows(user)).at(-1).id;
};
const put = (user, id, over) => user.api('PUT', `/api/schedules/${id}`,
  { ...input(), categoryId: user.defaultCategoryId, isCompleted: false, ...over });
const get = async (user, path) => {
  const res = await user.api('GET', path);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const starts = async (user, from, to) =>
  (await get(user, `/api/occurrences?from=${from}&to=${to}`)).map((o) => o.startDate);
const titles = async (user, query) => (await get(user, `/api/schedules?${query}`)).map((s) => s.title);

test('카테고리를 생략하면 기본에 저장하고 완료되지 않은 상태다', async () => {
  const a = await newUser();
  const id = await create(a, { title: '  장보기  ' });
  const saved = await row(id);
  assert.equal(saved.categoryId, a.defaultCategoryId);
  assert.equal(saved.title, '장보기');
  assert.equal(saved.isCompleted, false);
  const work = await app.addCategory(a, '업무');
  assert.equal((await row(await create(a, { categoryId: work }))).categoryId, work);
});

test('남의 카테고리, 없는 카테고리, 범위를 넘는 ID는 등록과 수정 모두 404이고 그대로다', async () => {
  const a = await newUser();
  const b = await newUser();
  const bWork = await app.addCategory(b, '업무');
  const id = await create(a);
  const before = await rows(a);
  for (const categoryId of [bWork, b.defaultCategoryId, 999999, 2147483648]) {
    is(await a.api('POST', '/api/schedules', input({ categoryId })), 404, NOT_FOUND);
    is(await put(a, id, { categoryId, title: '바뀜' }), 404, NOT_FOUND);
  }
  assert.deepEqual(await rows(a), before);
  assert.deepEqual(await rows(b), []);
});

const fail = (fields) => ({ ...INVALID, fields });
const END = '종료는 시작보다 빠를 수 없습니다.';
const REQUIRED = '필수 입력 항목입니다.';
const FORMAT = '형식이 올바르지 않습니다.';
const INVALID_CASES = [
  ['필수', { title: undefined, startDate: undefined, endDate: undefined },
    { title: REQUIRED, startDate: REQUIRED, endDate: REQUIRED }],
  ['제목 101자', { title: '가'.repeat(101) }, { title: '제목은 100자까지 입력할 수 있습니다.' }],
  ['종료일자가 빠름', { endDate: '2027-01-14' }, { endDate: END }],
  ['종료시간이 빠름', { startTime: '10:00', endTime: '09:59' }, { endTime: END }],
  ['시작시간만', { startTime: '10:00' }, { endTime: '시작시간과 종료시간을 모두 입력하거나 모두 비우세요.' }],
  ['반복 종료일', { repeatType: 'weekly', repeatUntil: '2027-01-14' },
    { repeatUntil: '반복 종료일은 시작일자보다 빠를 수 없습니다.' }],
  ['매일 3일', { repeatType: 'daily', endDate: '2027-01-17' }, { repeatType: '매일 반복은 24시간을 넘을 수 없습니다.' }],
  ['매주 8일', { repeatType: 'weekly', endDate: '2027-01-22' }, { repeatType: '매주 반복은 7일을 넘을 수 없습니다.' }],
  ['매월 29일', { repeatType: 'monthly', startDate: '2027-01-01', endDate: '2027-01-29' },
    { repeatType: '매월 반복은 28일을 넘을 수 없습니다.' }],
  ['매년 366일', { repeatType: 'yearly', startDate: '2027-01-01', endDate: '2028-01-01' },
    { repeatType: '매년 반복은 365일을 넘을 수 없습니다.' }],
  ['여러 필드', { title: '   ', endDate: '2027-01-14' }, { title: REQUIRED, endDate: END }],
  ['없는 날짜와 24:00', { startDate: '2027-02-30', startTime: '24:00', endTime: '' },
    { startDate: FORMAT, startTime: FORMAT, endTime: FORMAT }],
];

for (const [name, over, fields] of INVALID_CASES) {
  test(`입력 규칙: ${name}은 등록과 수정 모두 400이고 저장하지 않는다`, async () => {
    const a = await newUser();
    const id = await create(a);
    const before = await rows(a);
    is(await a.api('POST', '/api/schedules', input(over)), 400, fail(fields));
    is(await put(a, id, over), 400, fail(fields));
    assert.deepEqual(await rows(a), before);
  });
}

test('경계값은 저장된다: 100자 이모지, 같은 시각, 반복 길이의 한계', async () => {
  const a = await newUser();
  await create(a, { title: '😀'.repeat(100) });
  await create(a, { startTime: '10:00', endTime: '10:00' });
  await create(a, { repeatType: 'daily', endDate: '2027-01-16', startTime: '10:00', endTime: '10:00' });
  await create(a, { repeatType: 'daily', endDate: '2027-01-16', startTime: '22:00', endTime: '02:00' });
  await create(a, { repeatType: 'daily' });
  await create(a, { repeatType: 'weekly', endDate: '2027-01-21' });
  await create(a, { repeatType: 'monthly', startDate: '2027-01-01', endDate: '2027-01-28' });
  await create(a, { repeatType: 'yearly', startDate: '2027-01-01', endDate: '2027-12-31' });
  await create(a, { repeatType: 'weekly', repeatUntil: '2027-01-15' });
});

test('반복이 없으면 반복 종료일은 null로 저장한다', async () => {
  const a = await newUser();
  assert.equal((await row(await create(a, { repeatUntil: '2027-01-01' }))).repeatUntil, null);
});

test('시간이 겹치는 일정도 저장된다', async () => {
  const a = await newUser();
  const over = { startTime: '10:00', endTime: '11:00' };
  await create(a, over);
  await create(a, over);
  assert.equal((await rows(a)).length, 2);
});

const basis = async (id) => {
  const { repeatDay, repeatMonth } = await row(id);
  return [repeatDay, repeatMonth];
};

test('기준일: 등록할 때 시작일자에서 정한다', async () => {
  const a = await newUser();
  const day = (startDate, repeatType) => create(a, { startDate, endDate: startDate, repeatType });
  assert.deepEqual(await basis(await day('2027-01-31', 'monthly')), [31, null]);
  assert.deepEqual(await basis(await day('2028-02-29', 'yearly')), [29, 2]);
  assert.deepEqual(await basis(await day('2027-01-31', 'weekly')), [null, null]);
  assert.deepEqual(await basis(await day('2027-01-31', 'none')), [null, null]);
});

const BASIS_CASES = [
  ['시작과 유형이 그대로면 유지', '2027-02-28', '2027-02-28', 'monthly', [31, null]],
  ['유형을 매년으로 바꾸면 시작일자', '2027-02-28', '2027-02-28', 'yearly', [28, 2]],
  ['시작일자를 바꾸면 새 시작일자', '2027-01-31', '2027-02-05', 'monthly', [5, null]],
  ['매주로 바꾸면 없음', '2027-01-31', '2027-01-31', 'weekly', [null, null]],
];
for (const [name, previous, startDate, repeatType, expected] of BASIS_CASES) {
  test(`기준일 수정: ${name}`, async () => {
    const a = await newUser();
    const id = await app.addSchedule(a, { startDate: previous, repeatType: 'monthly', repeatDay: 31 });
    ok(await put(a, id, { title: '새 제목', startDate, endDate: startDate, repeatType }));
    assert.deepEqual(await basis(id), expected);
  });
}

const teamMeeting = { title: '팀 회의', startDate: '2027-01-04', endDate: '2027-01-04',
  startTime: '10:00', endTime: '11:00', repeatType: 'weekly', repeatUntil: '2027-01-25' };

test('S-03 팀 회의: 4회, 목록 한 건, 전체 수정, 첫 회차 날짜, 전체 삭제', async () => {
  const a = await newUser();
  const id = await create(a, teamMeeting);
  const four = ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'];
  assert.deepEqual(await starts(a, '2027-01-01', '2027-01-31'), four);
  assert.deepEqual(await titles(a, ''), ['팀 회의']);
  assert.equal((await get(a, `/api/schedules/${id}`)).startDate, '2027-01-04');

  ok(await put(a, id, { ...teamMeeting, startTime: '11:00', endTime: '12:00' }));
  const times = (await get(a, '/api/occurrences?from=2027-01-01&to=2027-01-31'))
    .map((o) => [o.startDate, o.startTime, o.endTime]);
  assert.deepEqual(times, four.map((d) => [d, '11:00', '12:00']));

  ok(await a.api('DELETE', `/api/schedules/${id}`));
  assert.equal(await row(id), undefined);
  assert.deepEqual(await starts(a, '2027-01-01', '2027-01-31'), []);
});

test('S-03 팀 회의의 날짜를 1월 5일로 바꾸면 3회이고 반복 종료일은 그대로다', async () => {
  const a = await newUser();
  const id = await create(a, teamMeeting);
  ok(await put(a, id, { ...teamMeeting, startDate: '2027-01-05', endDate: '2027-01-05' }));
  assert.deepEqual(await starts(a, '2027-01-01', '2027-02-11'), ['2027-01-05', '2027-01-12', '2027-01-19']);
  assert.equal((await row(id)).repeatUntil, '2027-01-25');
});

test('S-03 월세 납부: 말일 처리, 2월 5일로 수정하면 매월 5일', async () => {
  const a = await newUser();
  const rent = { startDate: '2027-01-31', endDate: '2027-01-31', repeatType: 'monthly' };
  const id = await create(a, rent);
  for (const day of ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']) {
    assert.deepEqual(await starts(a, day, day), [day]);
  }
  ok(await put(a, id, { ...rent, startDate: '2027-02-05', endDate: '2027-02-05' }));
  assert.deepEqual(await starts(a, '2027-02-01', '2027-03-14'), ['2027-02-05', '2027-03-05']);
});

test('S-03 기준일 31인 2월 28일 매월 반복을 매년으로 바꾸면 윤년에도 2월 28일이다', async () => {
  const a = await newUser();
  const id = await app.addSchedule(a, { startDate: '2027-02-28', repeatType: 'monthly', repeatDay: 31 });
  ok(await put(a, id, { startDate: '2027-02-28', endDate: '2027-02-28', repeatType: 'yearly' }));
  assert.deepEqual(await starts(a, '2028-02-01', '2028-03-13'), ['2028-02-28']);
});

test('S-03 2028년 2월 29일의 매년 반복은 2029년에 2월 28일이다', async () => {
  const a = await newUser();
  await create(a, { startDate: '2028-02-29', endDate: '2028-02-29', repeatType: 'yearly' });
  assert.deepEqual(await starts(a, '2029-02-01', '2029-03-14'), ['2029-02-28']);
});

test('완료: 같은 값을 두 번 보내도 204이고, 해제할 수 있다', async () => {
  const a = await newUser();
  const id = await create(a, teamMeeting);
  for (const isCompleted of [true, true, false, false]) {
    ok(await a.api('PUT', `/api/schedules/${id}/completion`, { isCompleted }));
    assert.equal((await row(id)).isCompleted, isCompleted);
  }
});

test('완료: boolean이 아니거나 생략하면 fields 없는 400이고 그대로다', async () => {
  const a = await newUser();
  const id = await create(a);
  for (const body of [{ isCompleted: 'true' }, { isCompleted: 1 }, { isCompleted: null }, {}]) {
    is(await a.api('PUT', `/api/schedules/${id}/completion`, body), 400, INVALID);
  }
  assert.equal((await row(id)).isCompleted, false);
});

test('남의 일정은 공유받았어도 수정, 삭제, 완료가 404이고 행이 그대로다', async () => {
  const a = await newUser();
  const b = await newUser();
  const bWork = await app.addCategory(b, '업무');
  const shared = await app.addSchedule(b, { categoryId: bWork });
  const hidden = await app.addSchedule(b);
  await app.addShare(a, b, [bWork]);
  const before = await rows(b);
  for (const id of [shared, hidden, 999999]) {
    is(await put(a, id, { title: '바뀜' }), 404, NOT_FOUND);
    is(await put(a, id, { title: '바뀜', categoryId: bWork }), 404, NOT_FOUND);
    is(await a.api('DELETE', `/api/schedules/${id}`), 404, NOT_FOUND);
    is(await a.api('PUT', `/api/schedules/${id}/completion`, { isCompleted: true }), 404, NOT_FOUND);
  }
  assert.deepEqual(await rows(b), before);
  assert.deepEqual(await rows(a), []);
});

test('차례로 수정하면 나중 내용이 남고, 삭제한 일정은 수정되지 않는다', async () => {
  const a = await newUser();
  const id = await create(a);
  ok(await put(a, id, { title: '첫 창', startDate: '2027-01-16', endDate: '2027-01-16' }));
  ok(await put(a, id, { title: '둘째 창', isCompleted: true }));
  const saved = await row(id);
  assert.deepEqual([saved.title, saved.startDate, saved.isCompleted], ['둘째 창', '2027-01-15', true]);
  ok(await a.api('DELETE', `/api/schedules/${id}`));
  is(await put(a, id, { title: '늦은 저장' }), 404, NOT_FOUND);
  is(await a.api('DELETE', `/api/schedules/${id}`), 404, NOT_FOUND);
  assert.deepEqual(await rows(a), []);
});

test('S-02 기한 경과에서 완료, 해제, 날짜 수정, 삭제', async () => {
  const a = await newUser();
  const report = { title: '분기 보고서', startDate: '2027-01-10', endDate: '2027-01-12' };
  const reportId = await create(a, report);
  const dentist = { title: '치과', startTime: '14:00', endTime: '15:00' };
  const dentistId = await create(a, dentist);
  assert.deepEqual(await titles(a, 'progress=overdue'), ['분기 보고서']);

  ok(await a.api('PUT', `/api/schedules/${reportId}/completion`, { isCompleted: true }));
  assert.deepEqual(await titles(a, 'progress=overdue'), []);
  assert.deepEqual(await titles(a, 'progress=completed'), ['분기 보고서']);

  ok(await a.api('PUT', `/api/schedules/${reportId}/completion`, { isCompleted: false }));
  assert.deepEqual(await titles(a, 'progress=overdue'), ['분기 보고서']);

  ok(await put(a, dentistId, { ...dentist, startDate: '2027-01-19', endDate: '2027-01-19' }));
  const listed = (await get(a, '/api/schedules')).find((s) => s.title === '치과');
  assert.equal(listed.startDate, '2027-01-19');
  assert.deepEqual(await starts(a, '2027-01-13', '2027-01-31'), ['2027-01-19']);

  ok(await a.api('DELETE', `/api/schedules/${dentistId}`));
  assert.deepEqual(await titles(a, ''), ['분기 보고서']);
  assert.deepEqual(await starts(a, '2027-01-13', '2027-01-31'), []);
});

test('로그에 일정 제목이 없고 업무 로그는 남는다', async (t) => {
  const a = await newUser();
  const mark = '비밀-7f3a-제목';
  app.logs.length = 0;
  const id = await create(a, { title: mark });
  ok(await put(a, id, { title: `${mark}-수정` }));
  ok(await a.api('PUT', `/api/schedules/${id}/completion`, { isCompleted: true }));
  is(await a.api('POST', '/api/schedules', input({ title: mark, endDate: '2027-01-01' })), 400, fail({ endDate: END }));
  is(await put(a, 999999, { title: mark }), 404, NOT_FOUND);

  await app.db.query('ALTER TABLE schedules DROP CONSTRAINT IF EXISTS test_block');
  t.after(() => app.db.query('ALTER TABLE schedules DROP CONSTRAINT IF EXISTS test_block'));
  await app.db.query("ALTER TABLE schedules ADD CONSTRAINT test_block CHECK (title <> '비밀-7f3a-500') NOT VALID");
  is(await a.api('POST', '/api/schedules', input({ title: '비밀-7f3a-500' })), 500,
    { message: '서버 오류가 발생했습니다.' });
  ok(await a.api('DELETE', `/api/schedules/${id}`));

  const log = app.logs.join('\n');
  assert.ok(!log.includes('비밀-7f3a'), log);
  for (const line of [
    `[schedule] 등록 userId=${a.id} scheduleId=${id}`,
    `[schedule] 수정 userId=${a.id} scheduleId=${id}`,
    `[schedule] 완료 변경 userId=${a.id} scheduleId=${id} isCompleted=true`,
    `[schedule] 삭제 userId=${a.id} scheduleId=${id}`,
  ]) assert.ok(app.logs.includes(line), `${line}\n${log}`);
  assert.match(log, /\[http\] 오류 status=500 method=POST path=\/api\/schedules/);
});
