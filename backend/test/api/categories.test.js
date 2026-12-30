import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, expect, snapshot, ERR } from './helper.js';

let app;
before(async () => { app = await startApp(); });
after(() => app.close());

let count = 0;
const newUser = () => app.addUser(`cat${(count += 1)}`, '이서연', '1997-05-10');
const names = async (user) => (await user.api('GET', '/api/categories')).body.map((c) => c.name);
const create = (user, name) => user.api('POST', '/api/categories', { name });
const rename = (user, id, name) => user.api('PUT', `/api/categories/${id}`, { name });
const remove = (user, id) => user.api('DELETE', `/api/categories/${id}`);
const DUPLICATE = ERR.field('name', '이미 있는 카테고리입니다.');

test('기본이 맨 앞이고 나머지는 가나다순이며 필드는 셋이다', async () => {
  const user = await newUser();
  for (const name of ['하루', '나들이', '가족']) expect(await create(user, name), 204, undefined);
  const { status, body } = await user.api('GET', '/api/categories');
  assert.equal(status, 200);
  assert.deepEqual(body.map((c) => [c.name, c.isDefault]), [['기본', true], ['가족', false], ['나들이', false], ['하루', false]]);
  for (const category of body) assert.deepEqual(Object.keys(category).sort(), ['id', 'isDefault', 'name']);
});

test('공유받은 카테고리는 내 카테고리 목록에 없다', async () => {
  const [a, b] = [await newUser(), await newUser()];
  await app.addShare(a, b, [await app.addCategory(b, '남의것')]);
  assert.deepEqual(await names(a), ['기본']);
});

test('이름 규칙을 어기면 400이고 저장하지 않는다', async () => {
  const user = await newUser();
  const id = await app.addCategory(user, '업무');
  const required = '필수 입력 항목입니다.';
  const long = '카테고리 이름은 20자까지 입력할 수 있습니다.';
  const cases = [
    [undefined, required], [null, required], ['', required], ['   ', required],
    [1, '형식이 올바르지 않습니다.'], ['가'.repeat(21), long], ['😀'.repeat(21), long],
  ];
  const before = await snapshot(app);
  for (const [name, message] of cases) {
    expect(await create(user, name), 400, ERR.invalid({ name: message }));
    expect(await rename(user, id, name), 400, ERR.invalid({ name: message }));
  }
  assert.deepEqual(await snapshot(app), before);
});

test('20자와 이모지 20개는 저장하고 앞뒤 공백은 지운다', async () => {
  const user = await newUser();
  for (const name of ['가'.repeat(20), '😀'.repeat(20), '  공백  ']) expect(await create(user, name), 204, undefined);
  assert.deepEqual((await names(user)).sort(), ['기본', '가'.repeat(20), '😀'.repeat(20), '공백'].sort());
});

test('추가와 변경의 중복은 409이고, 같은 이름 저장과 남과 같은 이름은 된다', async () => {
  const [user, other] = [await newUser(), await newUser()];
  const work = await app.addCategory(user, '업무');
  await app.addCategory(user, '개인');
  const before = await snapshot(app);
  expect(await create(user, '업무'), 409, DUPLICATE);
  expect(await create(user, ' 업무 '), 409, DUPLICATE);
  expect(await create(user, '기본'), 409, DUPLICATE);
  expect(await rename(user, work, '개인'), 409, DUPLICATE);
  expect(await rename(user, work, '기본'), 409, DUPLICATE);
  assert.deepEqual(await snapshot(app), before);
  expect(await rename(user, work, '업무'), 204, undefined);
  expect(await create(other, '업무'), 204, undefined);
  expect(await rename(user, work, '회사'), 204, undefined);
  assert.deepEqual(await names(user), ['기본', '개인', '회사']);
});

test('같은 이름 두 개를 동시에 추가하면 204 하나, 409 하나다', async () => {
  const user = await newUser();
  const results = await app.race('categories', [() => create(user, '동시'), () => create(user, '동시')]);
  assert.deepEqual(results.map((r) => r.status).sort(), [204, 409]);
  assert.deepEqual(await names(user), ['기본', '동시']);
});

test('기본, 남의 것, 없는 것은 이름 변경과 삭제가 404이고 그대로다', async () => {
  const [user, other] = [await newUser(), await newUser()];
  const theirs = await app.addCategory(other, '업무');
  const shared = await app.addCategory(other, '공유');
  await app.addShare(user, other, [shared]);
  const before = await snapshot(app);
  for (const id of [user.defaultCategoryId, other.defaultCategoryId, theirs, shared, 999999]) {
    expect(await rename(user, id, '바꿈'), 404, ERR.notFound);
    expect(await remove(user, id), 404, ERR.notFound);
  }
  expect(await rename(user, user.defaultCategoryId, ''), 400, ERR.invalid({ name: '필수 입력 항목입니다.' }));
  assert.deepEqual(await snapshot(app), before);
});

test('삭제하면 일정은 기본으로 옮겨지고 공유에서만 빠지며 공유는 유지된다', async () => {
  const [a, b] = [await newUser(), await newUser()];
  const work = await app.addCategory(b, '업무');
  const home = await app.addCategory(b, '개인');
  const share = await app.addShare(a, b, [work, home]);
  const moved = await app.addSchedule(b, { categoryId: work });
  const kept = await app.addSchedule(b, { categoryId: home });
  expect(await remove(b, work), 204, undefined);
  assert.deepEqual(await names(b), ['기본', '개인']);
  const rows = await app.db.query('SELECT id, category_id FROM schedules WHERE owner_id = $1 ORDER BY id', [b.id]);
  assert.deepEqual(rows, [{ id: moved, categoryId: b.defaultCategoryId }, { id: kept, categoryId: home }]);
  assert.deepEqual(await app.db.query('SELECT category_id FROM share_categories WHERE share_id = $1', [share]), [{ categoryId: home }]);
  assert.deepEqual(await app.db.query('SELECT status FROM shares WHERE id = $1', [share]), [{ status: 'active' }]);
  expect(await remove(b, work), 404, ERR.notFound);
});

test('삭제와 그 카테고리의 일정 등록이 겹쳐도 500이 없고 남은 일정은 기본이다', async () => {
  const user = await newUser();
  const work = await app.addCategory(user, '업무');
  await app.addSchedule(user, { categoryId: work });
  const [removed, added] = await app.race('schedules', [
    () => remove(user, work),
    () => user.api('POST', '/api/schedules', {
      title: '경합', startDate: '2027-01-15', endDate: '2027-01-15', startTime: null, endTime: null,
      categoryId: work, repeatType: 'none', repeatUntil: null,
    }),
  ]);
  expect(removed, 204, undefined);
  assert.ok(added.status === 204 || added.status === 404, `등록 ${added.status}`);
  const rows = await app.db.query('SELECT category_id FROM schedules WHERE owner_id = $1', [user.id]);
  assert.equal(rows.length, added.status === 204 ? 2 : 1);
  for (const row of rows) assert.equal(row.categoryId, user.defaultCategoryId);
});

test('삭제와 그 카테고리로 옮기는 수정이 겹쳐도 500이 없고 일정은 기본이다', async () => {
  const user = await newUser();
  const work = await app.addCategory(user, '업무');
  const id = await app.addSchedule(user);
  const [removed, updated] = await app.race('schedules', [
    () => remove(user, work),
    () => user.api('PUT', `/api/schedules/${id}`, {
      title: '경합', startDate: '2027-01-15', endDate: '2027-01-15', startTime: null, endTime: null,
      categoryId: work, repeatType: 'none', repeatUntil: null, isCompleted: false,
    }),
  ]);
  expect(removed, 204, undefined);
  if (updated.status !== 204) expect(updated, 404, ERR.notFound);
  const rows = await app.db.query('SELECT category_id FROM schedules WHERE id = $1', [id]);
  assert.deepEqual(rows, [{ categoryId: user.defaultCategoryId }]);
});

test('카테고리 업무 로그가 남는다', async () => {
  const user = await newUser();
  await app.addSchedule(user);
  app.logs.length = 0;
  await create(user, '업무');
  const { id } = (await user.api('GET', '/api/categories')).body[1];
  await app.addSchedule(user, { categoryId: id });
  await rename(user, id, '회사');
  await remove(user, id);
  const text = app.logs.join('\n');
  for (const line of [`[category] 추가 userId=${user.id} categoryId=${id}`, `[category] 이름 변경 userId=${user.id} categoryId=${id}`,
    `[category] 삭제 userId=${user.id} categoryId=${id} movedSchedules=1`]) {
    assert.ok(text.includes(line), `로그에 없음: ${line}\n${text}`);
  }
});
