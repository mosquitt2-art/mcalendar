import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, expect, snapshot, ERR, NOW } from './helper.js';

let app;
before(async () => { app = await startApp(); });
after(() => app.close());
beforeEach(() => app.setNow(NOW));

let count = 0;
const newUser = (name = '사용자', birthDate = '1997-05-10') => app.addUser(`share${(count += 1)}`, name, birthDate);
/** A(이서연 29), B(김민수 32)와 B의 업무, 개인 */
async function pair() {
  const a = await newUser('이서연', '1997-05-10');
  const b = await newUser('김민수', '1994-03-15');
  return { a, b, work: await app.addCategory(b, '업무'), home: await app.addCategory(b, '개인') };
}

const request = (user, loginId, message = '일정을 맞추려고 합니다.') => user.api('POST', '/api/shares', { loginId, message });
const act = (user, id, action, categoryIds) => (action === 'categories'
  ? user.api('PUT', `/api/shares/${id}/categories`, { categoryIds })
  : user.api('POST', `/api/shares/${id}/${action}`, action === 'approve' ? { categoryIds } : {}));
const lists = async (user) => {
  const result = await user.api('GET', '/api/shares');
  assert.equal(result.status, 200);
  assert.deepEqual(Object.keys(result.body).sort(), ['received', 'sent']);
  return result.body;
};
const status = async (id) => (await app.db.query('SELECT status FROM shares WHERE id = $1', [id]))[0].status;
const shared = async (id) => (await app.db.query(
  'SELECT category_id FROM share_categories WHERE share_id = $1 ORDER BY 1', [id])).map((r) => r.categoryId);
const rowsFor = async (a, b) => app.db.query(
  'SELECT id, status, message FROM shares WHERE subscriber_id = $1 AND owner_id = $2 ORDER BY id', [a.id, b.id]);
const conflict = {
  requested: ERR.field('loginId', '이미 요청했습니다. 응답을 기다려 주세요.'),
  active: ERR.field('loginId', '이미 공유받고 있습니다.'),
  canceled: ERR.field('loginId', '요청을 취소한 상대에게는 다시 요청할 수 없습니다.'),
};

test('요청 입력 오류와 없는 상대, 자신은 400이고 저장하지 않는다', async () => {
  const { a, b } = await pair();
  const required = '필수 입력 항목입니다.';
  const long = '메시지는 200자까지 입력할 수 있습니다.';
  const notFound = '해당 사용자를 찾을 수 없습니다.';
  const before = await snapshot(app);
  expect(await a.api('POST', '/api/shares', {}), 400, ERR.invalid({ loginId: required, message: required }));
  expect(await request(a, b.loginId, ''), 400, ERR.invalid({ message: required }));
  expect(await request(a, b.loginId, '   '), 400, ERR.invalid({ message: required }));
  expect(await request(a, b.loginId, '가'.repeat(201)), 400, ERR.invalid({ message: long }));
  expect(await request(a, 'no-such-user', '가'.repeat(201)), 400, ERR.invalid({ message: long }));
  expect(await request(a, 'no-such-user'), 400, ERR.invalid({ loginId: notFound }));
  expect(await request(a, b.loginId.toUpperCase()), 400, ERR.invalid({ loginId: notFound }));
  expect(await request(a, a.loginId), 400, ERR.invalid({ loginId: '자신에게는 요청할 수 없습니다.' }));
  assert.deepEqual(await snapshot(app), before);
});

test('200자(이모지 포함) 메시지는 앞뒤 공백을 지워 저장한다', async () => {
  const { a, b } = await pair();
  const message = `😀${'가'.repeat(199)}`;
  expect(await request(a, b.loginId, `  ${message}  `), 204, undefined);
  const [row] = await rowsFor(a, b);
  assert.deepEqual([row.status, row.message], ['requested', message]);
});

test('요청됨, 공유중, 취소됨에서 다시 요청하면 상태에 맞는 409다', async () => {
  for (const state of ['requested', 'active', 'canceled']) {
    const { a, b } = await pair();
    await app.addShare(a, b, [], state);
    const before = await snapshot(app);
    expect(await request(a, b.loginId), 409, conflict[state]);
    assert.deepEqual(await snapshot(app), before);
    // 반대 방향은 별개의 관계다
    expect(await request(b, a.loginId), 204, undefined);
  }
});

test('거절됨, 중지됨, 해지됨 뒤에는 다시 요청할 수 있다', async () => {
  for (const state of ['rejected', 'stopped', 'unsubscribed']) {
    const { a, b } = await pair();
    await app.addShare(a, b, [], state);
    expect(await request(a, b.loginId), 204, undefined);
    assert.deepEqual((await rowsFor(a, b)).map((r) => r.status), [state, 'requested']);
  }
});

test('승인과 변경의 잘못된 카테고리는 400이나 404이고 상태와 목록이 그대로다', async () => {
  const { a, b, work, home } = await pair();
  const c = await newUser();
  const theirs = await app.addCategory(a, '업무');
  const pending = await app.addShare(a, b, [], 'requested');
  const active = await app.addShare(c, b, [work]);
  const none = ERR.invalid({ categoryIds: '카테고리를 하나 이상 선택하세요.' });
  const format = ERR.invalid({ categoryIds: '형식이 올바르지 않습니다.' });
  const invalid = [[undefined, none], [null, none], [[], none], ['', format], ['1', format], [home, format],
    [[String(home)], format], [[1.5], format], [[null], format], [[home, home], format]];
  const missing = [[b.defaultCategoryId], [theirs], [999999], [2147483647], [2147483648], [0], [-1],
    [home, b.defaultCategoryId], [home, theirs], [home, 999999]];
  const before = await snapshot(app);
  for (const [id, action] of [[pending, 'approve'], [active, 'categories']]) {
    for (const [ids, body] of invalid) {
      const result = await act(b, id, action, ids);
      assert.deepEqual([action, ids, result.status, result.body], [action, ids, 400, body]);
    }
    for (const ids of missing) {
      const result = await act(b, id, action, ids);
      assert.deepEqual([action, ids, result.status, result.body], [action, ids, 404, ERR.notFound]);
    }
  }
  // 상태도 틀리고 카테고리도 틀리면 404, 입력 형식이 틀리면 400이 먼저
  expect(await act(b, active, 'approve', [b.defaultCategoryId]), 404, ERR.notFound);
  expect(await act(b, pending, 'categories', [b.defaultCategoryId]), 404, ERR.notFound);
  expect(await act(b, active, 'approve', []), 400, none);
  assert.deepEqual(await snapshot(app), before);
});

test('상태 전이: 6개 동작 x 6개 상태 x 3명', async () => {
  // 도메인 정의서 5.2: 동작마다 [할 수 있는 사람, 이전 상태, 다음 상태]
  const rules = {
    cancel: ['subscriber', 'requested', 'canceled'],
    approve: ['owner', 'requested', 'active'],
    reject: ['owner', 'requested', 'rejected'],
    categories: ['owner', 'active', 'active'],
    stop: ['owner', 'active', 'stopped'],
    unsubscribe: ['subscriber', 'active', 'unsubscribed'],
  };
  const { a, b, work, home } = await pair();
  const third = await newUser();
  const actors = {
    subscriber: [a, await app.addCategory(a, '구독자것')],
    owner: [b, home],
    third: [third, await app.addCategory(third, '제3자것')],
  };
  const wrong = [];
  let successes = 0;
  for (const [action, [party, from, to]] of Object.entries(rules)) {
    for (const state of ['requested', 'active', 'rejected', 'canceled', 'stopped', 'unsubscribed']) {
      for (const [role, [user, category]] of Object.entries(actors)) {
        const initial = state === 'active' ? [work] : [];
        const id = await app.addShare(a, b, initial, state);
        const result = await act(user, id, action, [category]);
        const expected = role !== party ? [404, ERR.notFound] : state !== from ? [409, ERR.changed] : [204, undefined];
        const next = expected[0] === 204 ? to : state;
        const actual = [result.status, result.body, await status(id)];
        const label = `${action} ${state} ${role}`;
        try {
          assert.deepEqual(actual, [...expected, next]);
          if (expected[0] !== 204) assert.deepEqual(await shared(id), initial);
          else if (action === 'approve' || action === 'categories') assert.deepEqual(await shared(id), [category]);
        } catch {
          wrong.push(`${label}: ${JSON.stringify(actual)} ${JSON.stringify(await shared(id))}`);
        }
        if (expected[0] === 204) successes += 1;
        await app.db.query('DELETE FROM share_categories WHERE share_id = $1', [id]);
        await app.db.query('DELETE FROM shares WHERE id = $1', [id]);
      }
    }
  }
  assert.equal(successes, 6);
  assert.deepEqual(wrong, []);
});

test('동시: 같은 요청 두 개는 204 하나, 409 하나, 행 하나다', async () => {
  const { a, b } = await pair();
  const results = await app.race('shares', [() => request(a, b.loginId), () => request(a, b.loginId)]);
  results.sort((x, y) => x.status - y.status);
  expect(results[0], 204, undefined);
  expect(results[1], 409, conflict.requested);
  assert.equal((await rowsFor(a, b)).length, 1);
});

test('동시: 승인과 취소는 하나만 성공한다', async () => {
  const { a, b, work } = await pair();
  const id = await app.addShare(a, b, [], 'requested');
  const [approved, canceled] = await app.race('shares', [() => act(b, id, 'approve', [work]), () => act(a, id, 'cancel')]);
  assert.deepEqual([approved.status, canceled.status].sort(), [204, 409]);
  expect(approved.status === 409 ? approved : canceled, 409, ERR.changed);
  assert.equal(await status(id), approved.status === 204 ? 'active' : 'canceled');
  assert.deepEqual(await shared(id), approved.status === 204 ? [work] : []);
});

test('동시: 같은 승인 두 개는 204 하나, 409 하나다', async () => {
  const { a, b, work } = await pair();
  const id = await app.addShare(a, b, [], 'requested');
  const results = await app.race('shares', [() => act(b, id, 'approve', [work]), () => act(b, id, 'approve', [work])]);
  assert.deepEqual(results.map((r) => r.status).sort(), [204, 409]);
  assert.deepEqual(await shared(id), [work]);
});

test('동시: 카테고리 변경과 중지는 중지가 언제나 성공한다', async () => {
  const { a, b, work, home } = await pair();
  const id = await app.addShare(a, b, [work]);
  const [changed, stopped] = await app.race('shares', [() => act(b, id, 'categories', [home]), () => act(b, id, 'stop')]);
  expect(stopped, 204, undefined);
  assert.ok(changed.status === 204 || changed.status === 409, `변경 ${changed.status}`);
  assert.equal(await status(id), 'stopped');
});

test('동시: 카테고리 변경 두 개는 둘 다 성공하고 마지막 목록은 둘 중 하나다', async () => {
  const { a, b, work, home } = await pair();
  const extra = await app.addCategory(b, '운동');
  const id = await app.addShare(a, b, [extra]);
  const results = await app.race('shares', [() => act(b, id, 'categories', [work]), () => act(b, id, 'categories', [home])]);
  assert.deepEqual(results.map((r) => r.status), [204, 204]);
  const last = await shared(id);
  assert.ok([[work], [home]].some((l) => JSON.stringify(l) === JSON.stringify(last)), JSON.stringify(last));
});

test('조회는 최근 요청순(같으면 ID 역순)이고 끝난 요청을 포함하며 제3자에게 안 보인다', async () => {
  const { a, b, work, home } = await pair();
  const [c, d, third] = [await newUser('박지훈'), await newUser('최유리'), await newUser()];
  app.setNow(new Date(NOW.getTime() + 60_000));
  const newest = await app.addShare(a, b, [work, home]);
  app.setNow(NOW);
  const first = await app.addShare(c, b, [work], 'stopped');
  const second = await app.addShare(d, b, [], 'rejected');
  const { received, sent } = await lists(b);
  assert.deepEqual(sent, []);
  assert.deepEqual(received.map((s) => s.id), [newest, second, first]);
  assert.deepEqual(received[0], {
    id: newest, displayName: '이서연(29)', message: '공유 요청', status: 'active',
    sharedCategories: [{ id: home, name: '개인' }, { id: work, name: '업무' }],
  });
  assert.deepEqual(received.slice(1).map((s) => [s.status, s.sharedCategories]), [['rejected', []], ['stopped', []]]);
  assert.deepEqual((await lists(a)).sent.map((s) => [s.id, s.displayName]), [[newest, '김민수(32)']]);
  assert.deepEqual(await lists(third), { received: [], sent: [] });
});

test('같은 이름과 나이인 상대는 방향과 상태에 상관없이 식별자를 붙인다', async () => {
  const a = await newUser('이서연', '1997-05-10');
  const b1 = await newUser('김민수', '1994-03-15');
  const b2 = await newUser('김민수', '1994-12-01');
  const older = await newUser('김민수', '1980-01-01');
  const s1 = await app.addShare(a, b1, [await app.addCategory(b1, '업무')]);
  await app.addShare(b2, a, [], 'requested'); // 반대 방향
  await app.addShare(a, older, [], 'requested');
  const view = async () => {
    const { received, sent } = await lists(a);
    return { received: received.map((s) => s.displayName), sent: sent.map((s) => s.displayName).sort() };
  };
  const expected = { received: [`김민수(32) ${b2.loginId}`], sent: [`김민수(32) ${b1.loginId}`, '김민수(47)'].sort() };
  assert.deepEqual(await view(), expected);
  expect(await act(a, s1, 'unsubscribe'), 204, undefined);
  assert.deepEqual(await view(), expected);
  const raw = JSON.stringify(await lists(a));
  for (const secret of ['birthDate', '1994-03-15', '1994-12-01', '1980-01-01', 'loginId']) assert.ok(!raw.includes(secret), secret);
});

test('관계없는 가입자와는 이름을 비교하지 않는다', async () => {
  const { a, b, work } = await pair();
  await newUser('김민수', '1994-03-15');
  await app.addShare(a, b, [work]);
  assert.equal((await lists(a)).sent[0].displayName, '김민수(32)');
});

test('공유 카테고리를 모두 삭제해도 공유중이고 목록은 빈 배열이다', async () => {
  const { a, b, work, home } = await pair();
  const id = await app.addShare(a, b, [work, home]);
  for (const category of [work, home]) expect(await b.api('DELETE', `/api/categories/${category}`), 204, undefined);
  for (const [user, key] of [[a, 'sent'], [b, 'received']]) {
    const [share] = (await lists(user))[key];
    assert.deepEqual([share.id, share.status, share.sharedCategories], [id, 'active', []]);
  }
});

test('S-07 거절, 재요청, 취소, 재요청 불가', async () => {
  const { a, b, work } = await pair();
  await app.addSchedule(b, { title: '고객 미팅', categoryId: work });
  expect(await request(a, b.loginId), 204, undefined);
  const [{ id: firstId, status: state }] = (await lists(a)).sent;
  assert.equal(state, 'requested');
  expect(await act(b, firstId, 'reject'), 204, undefined);
  expect(await a.api('GET', '/api/schedules'), 200, []);
  assert.deepEqual((await lists(a)).sent.map((s) => [s.displayName, s.status]), [['김민수(32)', 'rejected']]);
  app.setNow(new Date(NOW.getTime() + 60_000));
  expect(await request(a, b.loginId, '고친 메시지'), 204, undefined);
  const { sent } = await lists(a);
  assert.deepEqual(sent.map((s) => [s.status, s.message]), [['requested', '고친 메시지'], ['rejected', '일정을 맞추려고 합니다.']]);
  expect(await act(a, sent[0].id, 'cancel'), 204, undefined);
  assert.equal((await lists(a)).sent[0].status, 'canceled');
  expect(await act(b, sent[0].id, 'approve', [work]), 409, ERR.changed);
  expect(await request(a, b.loginId), 409, conflict.canceled);
  // 예외: 승인한 뒤에는 취소할 수 없다
  const other = await pair();
  const approved = await app.addShare(other.a, other.b, [other.work]);
  expect(await act(other.a, approved, 'cancel'), 409, ERR.changed);
  assert.equal(await status(approved), 'active');
});

test('공유 업무 로그가 남고 메시지는 남지 않는다', async () => {
  const { a, b, work, home } = await pair();
  app.logs.length = 0;
  const secret = '비밀-7f3a-메시지';
  expect(await request(a, b.loginId, secret), 204, undefined);
  const [{ id }] = await rowsFor(a, b);
  expect(await request(a, b.loginId, secret), 409, conflict.requested);
  expect(await request(a, 'no-such-user', secret), 400, ERR.invalid({ loginId: '해당 사용자를 찾을 수 없습니다.' }));
  expect(await request(a, b.loginId, secret.repeat(30)), 400, ERR.invalid({ message: '메시지는 200자까지 입력할 수 있습니다.' }));
  expect(await act(b, id, 'approve', [work, home]), 204, undefined);
  expect(await act(b, id, 'categories', [work]), 204, undefined);
  expect(await act(a, id, 'unsubscribe'), 204, undefined);
  expect(await act(a, id, 'unsubscribe'), 409, ERR.changed);
  const text = app.logs.join('\n');
  assert.ok(!text.includes('비밀-7f3a'), text);
  for (const line of [`[share] 요청 userId=${a.id} shareId=${id} ownerId=${b.id}`,
    `[share] 승인 userId=${b.id} shareId=${id} categoryIds=${work},${home}`,
    `[share] 카테고리 변경 userId=${b.id} shareId=${id} categoryIds=${work}`,
    `[share] 상태 변경 userId=${a.id} shareId=${id} status=unsubscribed`,
    `[http] 거부 status=409 method=POST path=/api/shares userId=${a.id} fields=loginId:already_requested`]) {
    assert.ok(text.includes(line), `로그에 없음: ${line}\n${text}`);
  }
});
