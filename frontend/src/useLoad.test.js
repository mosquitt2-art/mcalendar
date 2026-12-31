import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement, act } from 'react';

const win = { addEventListener() {}, HTMLIFrameElement: class {} };
const doc = { nodeType: 9, defaultView: win, addEventListener() {}, activeElement: null, body: null };
win.document = doc;
Object.assign(globalThis, { window: win, document: doc, IS_REACT_ACT_ENVIRONMENT: true });
const container = { nodeType: 1, tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: doc, addEventListener() {} };

globalThis.BroadcastChannel = class { postMessage() {} };
globalThis.location = { reload() {}, replace() {} };
let calls; // 응답을 테스트가 원하는 때에 돌려준다
globalThis.fetch = (url) => new Promise((resolve) => {
  calls.push({
    url,
    ok: (data) => resolve(new globalThis.Response(JSON.stringify(data), { status: 200 })),
    fail: (status) => resolve(new globalThis.Response('{}', { status })),
  });
});

const { createRoot } = await import('react-dom/client');
const { useLoad } = await import('./useLoad.js');

const settle = (fn) => act(async () => {
  fn();
  await new Promise((resolve) => globalThis.setImmediate(resolve));
});

async function mount(t, url) {
  calls = [];
  const hook = { renders: [] };
  const Probe = (props) => {
    hook.current = useLoad(props.url);
    hook.renders.push({ url: props.url, data: hook.current.data });
    return null;
  };
  const root = createRoot(container);
  hook.render = (next) => act(async () => root.render(createElement(Probe, { url: next })));
  t.after(() => act(async () => root.unmount()));
  await hook.render(url);
  return hook;
}

const loading = (hook) => {
  assert.equal(hook.current.data, undefined);
  assert.equal(hook.current.error, undefined);
};

test('불러오는 중이었다가 성공하면 data가 생긴다', async (t) => {
  const hook = await mount(t, '/api/a');
  loading(hook);
  assert.deepEqual(calls.map((c) => c.url), ['/api/a']);
  await settle(() => calls[0].ok([1]));
  assert.deepEqual(hook.current.data, [1]);
  assert.equal(hook.current.error, undefined);
});

test('실패하면 error가 생기고, reload하면 다시 불러오는 중이 된다', async (t) => {
  const hook = await mount(t, '/api/a');
  await settle(() => calls[0].fail(500));
  assert.equal(hook.current.error.status, 500);
  assert.equal(hook.current.data, undefined);
  await act(async () => hook.current.reload());
  loading(hook);
  assert.equal(calls.length, 2);
  await settle(() => calls[1].ok('ok'));
  assert.equal(hook.current.data, 'ok');
  assert.equal(hook.current.error, undefined);
});

test('reload는 새 결과가 올 때까지 이전 data를 유지한다', async (t) => {
  const hook = await mount(t, '/api/a');
  await settle(() => calls[0].ok('옛'));
  await act(async () => hook.current.reload());
  assert.equal(hook.current.data, '옛');
  assert.equal(calls.length, 2);
  await settle(() => calls[1].ok('새'));
  assert.equal(hook.current.data, '새');
});

test('reload 함수는 렌더가 바뀌어도 같다', async (t) => {
  const hook = await mount(t, '/api/a');
  const { reload } = hook.current;
  await settle(() => calls[0].ok(1));
  assert.equal(hook.current.reload, reload);
});

test('url이 바뀌면 곧바로 불러오는 중이고, 늦게 온 이전 응답은 버린다', async (t) => {
  const hook = await mount(t, '/api/a');
  await settle(() => calls[0].ok('A'));
  hook.renders.length = 0;
  await hook.render('/api/b');
  loading(hook);
  assert.ok(hook.renders.every((r) => r.data === undefined), '새 url에 이전 data가 한 번도 보이지 않는다');

  await hook.render('/api/c');
  await settle(() => calls[2].ok('C'));
  await settle(() => calls[1].ok('B'));
  assert.equal(hook.current.data, 'C');
});

test('늦게 온 이전 요청의 실패도 버린다', async (t) => {
  const hook = await mount(t, '/api/a');
  await hook.render('/api/b');
  await settle(() => calls[1].ok('B'));
  await settle(() => calls[0].fail(500));
  assert.equal(hook.current.data, 'B');
  assert.equal(hook.current.error, undefined);
});

test('url이 null이면 부르지 않는다', async (t) => {
  const hook = await mount(t, null);
  loading(hook);
  await act(async () => hook.current.reload());
  assert.equal(calls.length, 0);
  await hook.render('/api/a');
  assert.equal(calls.length, 1);
});
