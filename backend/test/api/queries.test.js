// BE-11: 목록, 캘린더, 상세, 필터 항목, 노출. S-04, 06, 08, 09, 10
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './helper.js';

const app = await startApp();
after(() => app.close());

const NOT_FOUND = { message: '이미 변경된 내용입니다. 새로 불러왔습니다.' };
const INVALID = { message: '입력 내용을 확인하세요.' };
const FORMAT = '형식이 올바르지 않습니다.';
const REQUIRED = '필수 입력 항목입니다.';
const JANUARY = 'from=2027-01-01&to=2027-01-31';

let seq = 0;
const ok = (res) => assert.equal(res.status, 204, JSON.stringify(res.body));
const is = (res, status, body) => assert.deepEqual({ status: res.status, body: res.body }, { status, body });
const get = async (user, path) => {
  const res = await user.api('GET', path);
  assert.equal(res.status, 200, `${path} ${JSON.stringify(res.body)}`);
  return res.body;
};
const titles = async (user, query = '') => (await get(user, `/api/schedules?${query}`)).map((s) => s.title);
const calendar = (user, query = JANUARY) => get(user, `/api/occurrences?${query}`);

/** 시나리오 1장의 데이터. 부를 때마다 새 A와 B다 */
async function scenario() {
  const n = ++seq;
  const a = await app.addUser(`seoyeon${n}`, '이서연', '1997-05-10');
  const b = await app.addUser(`minsu${n}`, '김민수', '1994-03-15');
  const aCat = { 기본: a.defaultCategoryId, 업무: await app.addCategory(a, '업무'), 개인: await app.addCategory(a, '개인') };
  const bCat = { 기본: b.defaultCategoryId, 업무: await app.addCategory(b, '업무'), 개인: await app.addCategory(b, '개인') };
  const add = (user, categoryId, title, startDate, over = {}) =>
    app.addSchedule(user, { categoryId, title, startDate, ...over });
  const at = (startTime, endTime) => ({ startTime, endTime });
  const ids = {
    meeting: await add(a, aCat.업무, '팀 회의', '2027-01-04',
      { ...at('10:00', '11:00'), repeatType: 'weekly', repeatUntil: '2027-01-25' }),
    report: await add(a, aCat.업무, '분기 보고서', '2027-01-10', { endDate: '2027-01-12' }),
    dentist: await add(a, aCat.기본, '치과', '2027-01-15', at('14:00', '15:00')),
    rent: await add(a, aCat.개인, '월세 납부', '2027-01-31', { repeatType: 'monthly', repeatDay: 31 }),
    customer: await add(b, bCat.업무, '고객 미팅', '2027-01-14', at('13:00', '14:00')),
    trip: await add(b, bCat.개인, '가족 여행', '2027-01-16', { endDate: '2027-01-17' }),
    hospital: await add(b, bCat.기본, '병원', '2027-01-18'),
  };
  const share = (status) => app.addShare(a, b, [bCat.업무], status);
  return { a, b, aCat, bCat, ids, share };
}
const MINE = ['팀 회의', '분기 보고서', '치과', '월세 납부'];
const SHARED = ['팀 회의', '분기 보고서', '고객 미팅', '치과', '월세 납부'];

/** 네 조회(목록, 캘린더, 상세, 필터 항목)에 보이는 상대의 것 */
async function visibleFrom({ a, b, bCat, ids }) {
  const list = (await get(a, '/api/schedules')).filter((s) => !s.isMine).map((s) => s.title);
  const occurrences = (await calendar(a)).filter((o) => !o.isMine).map((o) => o.title);
  const detail = [];
  for (const id of [ids.customer, ids.trip, ids.hospital]) {
    const res = await a.api('GET', `/api/schedules/${id}`);
    if (res.status === 200) detail.push(res.body.title);
    else is(res, 404, NOT_FOUND);
  }
  const option = (await get(a, '/api/filter-options')).find((o) => o.userId === b.id);
  const names = Object.fromEntries(Object.entries(bCat).map(([name, id]) => [id, name]));
  return { list, occurrences, detail, categories: option?.categories.map((c) => names[c.id] ?? c.name) };
}
const sees = (titlesSeen, categories) =>
  ({ list: titlesSeen, occurrences: titlesSeen, detail: titlesSeen, categories });
const NOTHING = sees([], undefined);

test('S-04 목록의 7단계', async () => {
  const { a } = await scenario();
  assert.deepEqual(await titles(a), MINE);
  assert.deepEqual(await titles(a, 'from=2027-01-13&to=2027-01-20'), ['팀 회의', '치과']);
  assert.deepEqual(await titles(a, 'from=2027-01-12&to=2027-01-20'), ['팀 회의', '분기 보고서', '치과']);
  assert.deepEqual(await titles(a, 'sort=end_date'), ['분기 보고서', '치과', '팀 회의', '월세 납부']);
  assert.deepEqual(await titles(a, 'sort=progress'), ['분기 보고서', '팀 회의', '치과', '월세 납부']);
  assert.deepEqual(await titles(a, 'sort=category'), ['월세 납부', '치과', '팀 회의', '분기 보고서']);
  assert.deepEqual(await titles(a, 'progress=in_progress&progress=not_started&from=2027-01-13&to=2027-01-20'),
    ['팀 회의', '치과']);
});

test('정렬: 시작일자가 기본이고 소유자순은 이름 가나다순이다', async () => {
  const { a, share } = await scenario();
  await share();
  assert.deepEqual(await titles(a, 'sort=start_date'), SHARED);
  assert.deepEqual(await titles(a, 'sort=owner'), ['고객 미팅', ...MINE]);
});

test('목록의 필드와 값이 명세의 예시와 같다', async () => {
  const { a, ids, share } = await scenario();
  await share();
  const item = (id, title, isMine, categoryName, startDate, lastEndDate, startTime, endTime, repeatType, progress) =>
    ({ id, title, isMine, ownerDisplayName: isMine ? '이서연(나)' : '김민수(32)', categoryName, startDate,
      lastEndDate, startTime, endTime, repeatType, isCompleted: false, progress });
  assert.deepEqual(await get(a, '/api/schedules'), [
    item(ids.meeting, '팀 회의', true, '업무', '2027-01-04', '2027-01-25', '10:00', '11:00', 'weekly', 'in_progress'),
    item(ids.report, '분기 보고서', true, '업무', '2027-01-10', '2027-01-12', null, null, 'none', 'overdue'),
    item(ids.customer, '고객 미팅', false, '업무', '2027-01-14', '2027-01-14', '13:00', '14:00', 'none', 'not_started'),
    item(ids.dentist, '치과', true, '기본', '2027-01-15', '2027-01-15', '14:00', '15:00', 'none', 'not_started'),
    item(ids.rent, '월세 납부', true, '개인', '2027-01-31', null, null, null, 'monthly', 'not_started'),
  ]);
});

test('캘린더: 1월의 회차 전부와 순서', async () => {
  const { a, share } = await scenario();
  await share();
  assert.deepEqual((await calendar(a)).map((o) => `${o.startDate} ${o.title}`), [
    '2027-01-04 팀 회의', '2027-01-10 분기 보고서', '2027-01-11 팀 회의', '2027-01-14 고객 미팅',
    '2027-01-15 치과', '2027-01-18 팀 회의', '2027-01-25 팀 회의', '2027-01-31 월세 납부',
  ]);
});

test('캘린더의 필드와 firstStart가 명세의 예시와 같다', async () => {
  const { a, ids, share } = await scenario();
  await share();
  const occurrence = (scheduleId, title, isMine, categoryName, startDate, endDate, startTime, endTime, repeatType,
    first = startDate) => ({ scheduleId, title, isMine, ownerDisplayName: isMine ? '이서연(나)' : '김민수(32)',
    categoryName, startDate, endDate, startTime, endTime, repeatType, firstStart: { startDate: first, startTime } });
  assert.deepEqual(await calendar(a, 'from=2027-01-10&to=2027-01-16'), [
    occurrence(ids.report, '분기 보고서', true, '업무', '2027-01-10', '2027-01-12', null, null, 'none'),
    occurrence(ids.meeting, '팀 회의', true, '업무', '2027-01-11', '2027-01-11', '10:00', '11:00', 'weekly', '2027-01-04'),
    occurrence(ids.customer, '고객 미팅', false, '업무', '2027-01-14', '2027-01-14', '13:00', '14:00', 'none'),
    occurrence(ids.dentist, '치과', true, '기본', '2027-01-15', '2027-01-15', '14:00', '15:00', 'none'),
  ]);
});

test('캘린더: 같은 날은 종일이 먼저, 다음은 시간, 제목 순이다', async () => {
  const a = await app.addUser(`order${++seq}`, '이서연', '1997-05-10');
  for (const [title, startTime] of [['나', '10:00'], ['가', '10:00'], ['라', '09:00'], ['하', null]]) {
    await app.addSchedule(a, { title, startTime, endTime: startTime });
  }
  assert.deepEqual((await calendar(a)).map((o) => o.title), ['하', '라', '가', '나']);
});

test('완료한 반복 일정도 캘린더에 모든 회차가 나온다', async () => {
  const { a, ids } = await scenario();
  ok(await a.api('PUT', `/api/schedules/${ids.meeting}/completion`, { isCompleted: true }));
  assert.equal((await calendar(a)).filter((o) => o.scheduleId === ids.meeting).length, 4);
  assert.deepEqual(await titles(a, 'progress=completed'), ['팀 회의']);
});

// [고른 사용자, 고른 카테고리, 목록 순서]
const S08 = [
  [[], [], SHARED],
  [['a'], [], MINE],
  [['b'], [], ['고객 미팅']],
  [['a'], ['업무'], ['팀 회의', '분기 보고서']],
  [[], ['업무'], ['팀 회의', '분기 보고서', '고객 미팅']],
  [['b'], ['업무'], ['팀 회의', '분기 보고서', '고객 미팅']],
];
S08.forEach(([users, categories, expected], i) => {
  test(`S-08 ${i + 1}단계: 목록과 캘린더의 일정이 같다`, async () => {
    const data = await scenario();
    await data.share();
    const query = [
      ...users.map((u) => `userIds=${data[u].id}`),
      ...categories.map((c) => `categoryIds=${data.aCat[c]}`),
    ].join('&');
    assert.deepEqual(await titles(data.a, query), expected);
    const inCalendar = new Set((await calendar(data.a, `${JANUARY}&${query}`)).map((o) => o.title));
    assert.deepEqual([...inCalendar].sort(), [...expected].sort());
  });
});

test('필터: 볼 수 없는 ID와 일정 없는 카테고리', async () => {
  const data = await scenario();
  await data.share();
  const { a, b, bCat } = data;
  const empty = await app.addCategory(a, '빈 카테고리');
  const stranger = await app.addUser(`stranger${++seq}`, '박지훈', '1990-01-01');
  assert.deepEqual(await titles(a, `categoryIds=${bCat.개인}`), SHARED);
  assert.deepEqual(await titles(a, `categoryIds=${stranger.defaultCategoryId}&categoryIds=999999999999`), SHARED);
  assert.deepEqual(await titles(a, `userIds=${stranger.id}`), []);
  assert.deepEqual(await titles(a, `categoryIds=${empty}`), ['고객 미팅']);
  assert.deepEqual(await titles(a, `userIds=${a.id}&userIds=${b.id}`), SHARED);
});

test('기간: 목록은 한쪽만 보낼 수 있다', async () => {
  const { a } = await scenario();
  assert.deepEqual(await titles(a, 'from=2027-01-13'), ['팀 회의', '치과', '월세 납부']);
  assert.deepEqual(await titles(a, 'to=2027-01-10'), ['팀 회의', '분기 보고서']);
  assert.deepEqual(await titles(a, 'from=2027-01-15&to=2027-01-15'), ['치과']);
});

test('기간: 캘린더는 42일까지다', async () => {
  const { a } = await scenario();
  await calendar(a, 'from=2027-01-01&to=2027-02-11');
  is(await a.api('GET', '/api/occurrences?from=2027-01-01&to=2027-02-12'), 400,
    { ...INVALID, fields: { to: '42일까지 조회할 수 있습니다.' } });
});

const BAD_QUERIES = [
  ['/api/schedules?from=2027-01-20&to=2027-01-13', { to: '종료일은 시작일보다 빠를 수 없습니다.' }],
  ['/api/occurrences?from=2027-01-20&to=2027-01-13', { to: '종료일은 시작일보다 빠를 수 없습니다.' }],
  ['/api/occurrences', { from: REQUIRED, to: REQUIRED }],
  ['/api/schedules?userIds=abc', { userIds: FORMAT }],
  ['/api/schedules?categoryIds=abc', { categoryIds: FORMAT }],
  [`/api/occurrences?${JANUARY}&userIds=abc`, { userIds: FORMAT }],
  ['/api/schedules?sort=', { sort: FORMAT }],
  ['/api/schedules?sort=title', { sort: FORMAT }],
  ['/api/schedules?progress=x', { progress: FORMAT }],
  ['/api/schedules?from=', { from: FORMAT }],
  ['/api/schedules?from=2027-02-30', { from: FORMAT }],
];
for (const [path, fields] of BAD_QUERIES) {
  test(`쿼리 오류 400: ${path}`, async () => {
    const a = await app.addUser(`query${++seq}`, '이서연', '1997-05-10');
    is(await a.api('GET', path), 400, { ...INVALID, fields });
  });
}

test('노출: 승인한 업무만 네 조회에 보이고, A의 일정은 B에게 안 보인다', async () => {
  const data = await scenario();
  await data.share();
  assert.deepEqual(await visibleFrom(data), sees(['고객 미팅'], ['업무']));
  const { b, a, ids } = data;
  assert.deepEqual(await titles(b), ['고객 미팅', '가족 여행', '병원']);
  assert.ok((await calendar(b)).every((o) => o.isMine));
  is(await b.api('GET', `/api/schedules/${ids.meeting}`), 404, NOT_FOUND);
  assert.deepEqual((await get(b, '/api/filter-options')).map((o) => o.userId), [b.id]);
  is(await a.api('GET', '/api/schedules/999999'), 404, NOT_FOUND);
});

for (const status of ['requested', 'rejected', 'canceled', 'stopped', 'unsubscribed']) {
  test(`노출: ${status} 상태에서는 공유 카테고리가 남아 있어도 아무것도 안 보인다`, async () => {
    const data = await scenario();
    await data.share(status);
    assert.deepEqual(await visibleFrom(data), NOTHING);
    assert.deepEqual(await titles(data.a), MINE);
  });
}

test("노출: '기본'을 공유 카테고리에 억지로 넣어도 보이지 않는다", async () => {
  const data = await scenario();
  const shareId = await data.share();
  await app.db.query('INSERT INTO share_categories (share_id, category_id, owner_id) VALUES ($1, $2, $3)',
    [shareId, data.bCat.기본, data.b.id]);
  assert.deepEqual(await visibleFrom(data), sees(['고객 미팅'], ['업무']));
});

test('S-06 승인 뒤에 추가하고 수정한 일정이 다음 조회에 보인다', async () => {
  const data = await scenario();
  const { a, b, bCat } = data;
  const shareId = await data.share('requested');
  assert.deepEqual(await visibleFrom(data), NOTHING);
  ok(await b.api('POST', `/api/shares/${shareId}/approve`, { categoryIds: [bCat.업무] }));
  assert.deepEqual(await titles(a), SHARED);
  const proposal = { title: '제안 발표', startDate: '2027-01-21', endDate: '2027-01-21', startTime: null,
    endTime: null, categoryId: bCat.업무, repeatType: 'none', repeatUntil: null };
  ok(await b.api('POST', '/api/schedules', proposal));
  const added = (await get(a, '/api/schedules')).find((s) => s.title === '제안 발표');
  assert.equal(added.ownerDisplayName, '김민수(32)');
  ok(await b.api('PUT', `/api/schedules/${added.id}`, { ...proposal, title: '제안 발표 2', isCompleted: true }));
  const changed = await get(a, `/api/schedules/${added.id}`);
  assert.deepEqual([changed.title, changed.isCompleted, changed.progress], ['제안 발표 2', true, 'completed']);
});

test('S-09 카테고리 변경, 이름 변경, 삭제, 다시 선택', async () => {
  const data = await scenario();
  const { a, b, bCat, ids } = data;
  const shareId = await data.share();
  const choose = (categoryId) => b.api('PUT', `/api/shares/${shareId}/categories`, { categoryIds: [categoryId] });

  ok(await choose(bCat.개인));
  assert.deepEqual(await visibleFrom(data), sees(['가족 여행'], ['개인']));

  ok(await b.api('PUT', `/api/categories/${bCat.개인}`, { name: '가족' }));
  assert.equal((await get(a, `/api/schedules/${ids.trip}`)).categoryName, '가족');

  ok(await b.api('DELETE', `/api/categories/${bCat.개인}`));
  assert.equal((await get(b, `/api/schedules/${ids.trip}`)).categoryName, '기본');
  assert.deepEqual(await visibleFrom(data), sees([], []));
  assert.equal((await get(a, '/api/shares')).sent[0].status, 'active');

  ok(await choose(bCat.업무));
  assert.deepEqual(await visibleFrom(data), sees(['고객 미팅'], ['업무']));
});

test('일정을 공유하지 않는 카테고리나 기본으로 옮기면 사라진다', async () => {
  for (const target of ['개인', '기본']) {
    const data = await scenario();
    await data.share();
    ok(await data.b.api('PUT', `/api/schedules/${data.ids.customer}`, { title: '고객 미팅',
      startDate: '2027-01-14', endDate: '2027-01-14', startTime: '13:00', endTime: '14:00',
      categoryId: data.bCat[target], repeatType: 'none', repeatUntil: null, isCompleted: false }));
    assert.deepEqual(await visibleFrom(data), sees([], ['업무']), target);
  }
});

test('S-10 중지, 다시 요청, 승인, 구독 해지', async () => {
  const data = await scenario();
  const { a, b, bCat } = data;
  const first = await data.share();

  ok(await b.api('POST', `/api/shares/${first}/stop`));
  assert.deepEqual(await visibleFrom(data), NOTHING);
  assert.equal((await get(a, '/api/shares')).sent[0].status, 'stopped');

  ok(await a.api('POST', '/api/shares', { loginId: b.loginId, message: '프로젝트 일정을 맞추려고 합니다.' }));
  const [again] = (await get(a, '/api/shares')).sent;
  assert.equal(again.status, 'requested');
  assert.deepEqual(await visibleFrom(data), NOTHING);

  ok(await b.api('POST', `/api/shares/${again.id}/approve`, { categoryIds: [bCat.업무] }));
  assert.deepEqual(await visibleFrom(data), sees(['고객 미팅'], ['업무']));

  ok(await a.api('POST', `/api/shares/${again.id}/unsubscribe`));
  assert.deepEqual(await visibleFrom(data), NOTHING);
  assert.equal((await get(a, '/api/shares')).sent[0].status, 'unsubscribed');
  ok(await a.api('POST', '/api/shares', { loginId: b.loginId, message: '다시 요청' }));
});

test('상세: 명세의 필드, 반복은 첫 회차의 날짜, 생년월일과 식별자가 없다', async () => {
  const data = await scenario();
  await data.share();
  const { a, aCat, bCat, ids } = data;
  assert.deepEqual(await get(a, `/api/schedules/${ids.meeting}`), {
    id: ids.meeting, title: '팀 회의', isMine: true, ownerDisplayName: '이서연(나)', categoryId: aCat.업무,
    categoryName: '업무', startDate: '2027-01-04', endDate: '2027-01-04', startTime: '10:00', endTime: '11:00',
    repeatType: 'weekly', repeatUntil: '2027-01-25', isCompleted: false, progress: 'in_progress',
  });
  assert.deepEqual(await get(a, `/api/schedules/${ids.customer}`), {
    id: ids.customer, title: '고객 미팅', isMine: false, ownerDisplayName: '김민수(32)', categoryId: bCat.업무,
    categoryName: '업무', startDate: '2027-01-14', endDate: '2027-01-14', startTime: '13:00', endTime: '14:00',
    repeatType: 'none', repeatUntil: null, isCompleted: false, progress: 'not_started',
  });
});

test('필터 항목: 자신, 공유중인 소유자의 이름순, 기본이 맨 앞', async () => {
  const data = await scenario();
  await data.share();
  const { a, b, aCat, bCat } = data;
  const kang = await app.addUser(`kang${++seq}`, '강하늘', '1994-03-15');
  const pending = await app.addUser(`pending${++seq}`, '가나다', '1994-03-15');
  const kangWork = await app.addCategory(kang, '업무');
  await app.addShare(a, kang, [kangWork]);
  await app.addShare(a, pending, [], 'requested');
  assert.deepEqual(await get(a, '/api/filter-options'), [
    { userId: a.id, displayName: '이서연(나)', categories: [
      { id: aCat.기본, name: '기본' }, { id: aCat.개인, name: '개인' }, { id: aCat.업무, name: '업무' }] },
    { userId: kang.id, displayName: '강하늘(32)', categories: [{ id: kangWork, name: '업무' }] },
    { userId: b.id, displayName: '김민수(32)', categories: [{ id: bCat.업무, name: '업무' }] },
  ]);
});

test('이름과 나이가 같은 소유자는 식별자를 붙이고, 어떤 응답에도 생년월일이 없다', async () => {
  const data = await scenario();
  await data.share();
  const { a, b, ids } = data;
  const twin = await app.addUser(`twin${++seq}`, '김민수', '1994-03-15');
  const twinWork = await app.addCategory(twin, '업무');
  await app.addSchedule(twin, { title: '쌍둥이 일정', categoryId: twinWork });
  const shareId = await app.addShare(a, twin, [twinWork]);
  const owners = async () => Object.fromEntries((await get(a, '/api/schedules'))
    .filter((s) => !s.isMine).map((s) => [s.title, s.ownerDisplayName]));
  assert.deepEqual(await owners(), { '고객 미팅': `김민수(32) ${b.loginId}`, '쌍둥이 일정': `김민수(32) ${twin.loginId}` });

  const responses = JSON.stringify([
    await get(a, '/api/schedules'), await calendar(a), await get(a, '/api/filter-options'),
    await get(a, `/api/schedules/${ids.customer}`), await get(a, '/api/shares'),
  ]);
  assert.doesNotMatch(responses, /1994-03-15|1997-05-10|birth|loginId|password/);

  // 한쪽 공유가 끝나도 식별자는 남는다(S-06 예외)
  ok(await a.api('POST', `/api/shares/${shareId}/unsubscribe`));
  assert.deepEqual(await owners(), { '고객 미팅': `김민수(32) ${b.loginId}` });
});

test('관계없는 가입자와는 이름과 나이를 비교하지 않는다', async () => {
  const data = await scenario();
  await data.share();
  await app.addUser(`other${++seq}`, '김민수', '1994-03-15');
  const option = (await get(data.a, '/api/filter-options')).at(-1);
  assert.equal(option.displayName, '김민수(32)');
});
