import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement, act } from 'react';

const win = { addEventListener() {}, HTMLIFrameElement: class {} };
const doc = { nodeType: 9, defaultView: win, addEventListener() {}, activeElement: null, body: null };
win.document = doc;
Object.assign(globalThis, { window: win, document: doc, IS_REACT_ACT_ENVIRONMENT: true });
const container = { nodeType: 1, tagName: 'DIV', namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: doc, addEventListener() {} };

// useSave가 api.js를 가져오므로 필요하다
globalThis.BroadcastChannel = class { postMessage() {} };
globalThis.location = { reload() {}, replace() {} };

const { createRoot } = await import('react-dom/client');
const { useSave } = await import('./useSave.js');

async function mount(t, onStale) {
  const hook = {};
  const Probe = () => { hook.current = useSave(onStale); return null; };
  const root = createRoot(container);
  t.after(() => act(async () => root.unmount()));
  await act(async () => root.render(createElement(Probe)));
  return hook;
}

const run = (hook, action) => act(async () => { await hook.current.save(action); });
const failWith = (error) => async () => { throw error; };

test('저장 중에는 saving이고, 두 번째 호출은 무시하며, 끝나면 풀린다', async (t) => {
  const hook = await mount(t);
  assert.equal(hook.current.saving, false);
  assert.equal(hook.current.error, undefined);
  let release;
  let count = 0;
  const action = () => { count += 1; return new Promise((resolve) => { release = resolve; }); };
  const { save } = hook.current;
  await act(async () => { save(action); save(action); }); // 다시 그리기 전의 연타
  assert.equal(count, 1);
  assert.equal(hook.current.saving, true);
  await act(async () => { hook.current.save(action); });
  assert.equal(count, 1);
  await act(async () => release());
  assert.equal(hook.current.saving, false);
  await act(async () => { hook.current.save(action); });
  assert.equal(count, 2);
  await act(async () => release());
});

test('실패하면 error에 담고 saving을 푼다. 다시 저장하면 error를 지운다', async (t) => {
  const hook = await mount(t);
  const error = { status: 500 };
  await run(hook, failWith(error));
  assert.equal(hook.current.error, error);
  assert.equal(hook.current.saving, false);
  let release;
  await act(async () => { hook.current.save(() => new Promise((resolve) => { release = resolve; })); });
  assert.equal(hook.current.error, undefined);
  assert.equal(hook.current.saving, true);
  await act(async () => release());
});

test('404와 fields 없는 409는 error 대신 onStale(message)', async (t) => {
  const messages = [];
  const hook = await mount(t, (m) => messages.push(m));
  await run(hook, failWith({ status: 404, message: '없음' }));
  assert.equal(hook.current.error, undefined);
  await run(hook, failWith({ status: 409, message: '이미 변경됨' }));
  assert.equal(hook.current.error, undefined);
  assert.equal(hook.current.saving, false);
  assert.deepEqual(messages, ['없음', '이미 변경됨']);

  const duplicate = { status: 409, message: '중복', fields: { name: '중복' } };
  await run(hook, failWith(duplicate));
  assert.equal(hook.current.error, duplicate);
  const server = { status: 500, message: '오류' };
  await run(hook, failWith(server));
  assert.equal(hook.current.error, server);
  assert.equal(messages.length, 2);
});

test('onStale이 없으면 404도 error에 담는다', async (t) => {
  const hook = await mount(t);
  const error = { status: 404 };
  await run(hook, failWith(error));
  assert.equal(hook.current.error, error);
});

test('error.fields가 생기면 첫 오류 입력란에 초점을 둔다', async (t) => {
  const hook = await mount(t);
  const selectors = [];
  let focused = 0;
  hook.current.formRef.current = {
    querySelector: (s) => { selectors.push(s); return { focus: () => { focused += 1; } }; },
  };
  await run(hook, failWith({ status: 500 }));
  assert.equal(focused, 0);
  await run(hook, failWith({ status: 400, fields: { title: '필수입니다.' } }));
  assert.equal(focused, 1);
  assert.deepEqual(selectors, ['[aria-invalid="true"]']);
  await run(hook, failWith({ status: 400, fields: { title: '필수입니다.' } })); // 같은 오류를 다시
  assert.equal(focused, 2);
});

test('폼이나 오류 입력란이 없어도 fields 오류를 처리한다', async (t) => {
  const hook = await mount(t);
  await run(hook, failWith({ status: 400, fields: {} }));
  assert.equal(hook.current.error.status, 400);
  hook.current.formRef.current = { querySelector: () => null };
  await run(hook, failWith({ status: 400, fields: { a: '1' } }));
  assert.equal(hook.current.error.status, 400);
});
