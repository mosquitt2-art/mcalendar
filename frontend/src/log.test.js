import { test } from 'node:test';
import assert from 'node:assert/strict';

// createLog가 console.info를 bind하므로 mock을 먼저 걸고 가져온다
const load = async (t) => {
  const info = t.mock.method(console, 'info', () => {});
  return { info, ...(await import('./log.js')) };
};

test('Node에서는 log가 꺼져 있다', async (t) => {
  const { info, log } = await load(t);
  log('숨김');
  assert.equal(info.mock.callCount(), 0);
});

test('createLog(true)는 접두어와 인자를 넘긴다', async (t) => {
  const { info, createLog } = await load(t);
  createLog(true)('요청', 200);
  assert.deepEqual(info.mock.calls.map((c) => c.arguments), [['[mcalendar]', '요청', 200]]);
});

test('createLog(false)는 부르지 않는다', async (t) => {
  const { info, createLog } = await load(t);
  createLog(false)('숨김');
  assert.equal(info.mock.callCount(), 0);
});
