import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHARE_TRANSITIONS, assertShareTransition } from '../../src/domain/share.js';
import { ConflictError, NotFoundError } from '../../src/domain/errors.js';

// 5.2에서 직접 옮긴 값. [당사자, 시작 상태, 결과 상태]
const allowed = {
  approve: ['owner', 'requested', 'active'],
  reject: ['owner', 'requested', 'rejected'],
  cancel: ['subscriber', 'requested', 'canceled'],
  changeCategories: ['owner', 'active', 'active'],
  stop: ['owner', 'active', 'stopped'],
  unsubscribe: ['subscriber', 'active', 'unsubscribed'],
};
const statuses = ['requested', 'active', 'rejected', 'canceled', 'stopped', 'unsubscribed'];
const users = { subscriber: 1, owner: 2, stranger: 3 };

test('SHARE_TRANSITIONS는 5.2의 6개다', () => {
  assert.deepEqual(SHARE_TRANSITIONS,
    Object.fromEntries(Object.entries(allowed).map(([action, [by, from, to]]) => [action, { by, from, to }])));
});

test('6개 동작 × 6개 상태 × 3명', () => {
  let passed = 0;
  let total = 0;
  for (const [action, [by, from]] of Object.entries(allowed)) {
    for (const status of statuses) {
      for (const [role, userId] of Object.entries(users)) {
        const share = Object.freeze({ subscriberId: 1, ownerId: 2, status });
        const run = () => assertShareTransition(action, share, userId);
        const label = `${action} ${status} ${role}`;
        total += 1;
        if (role !== by) assert.throws(run, NotFoundError, label);
        else if (status !== from) {
          assert.throws(run, (e) => {
            assert.ok(e instanceof ConflictError, `${label}: ${e}`);
            assert.deepEqual(e.fields, {});
            return true;
          });
        } else {
          assert.equal(run(), undefined, label);
          passed += 1;
        }
      }
    }
  }
  assert.equal(total, 108);
  assert.equal(passed, 6);
});

test('공유가 없으면 NotFoundError', () => {
  for (const action of Object.keys(allowed)) {
    assert.throws(() => assertShareTransition(action, null, 2), NotFoundError);
  }
});
