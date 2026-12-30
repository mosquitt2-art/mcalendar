import { koreaNow } from '../domain/dates.js';
import { displayNames } from '../domain/display-name.js';
import { ConflictError, InputError } from '../domain/errors.js';
import { sortCategories } from '../domain/filter-sort.js';
import { assertShareTransition, SHARE_TRANSITIONS } from '../domain/share.js';
import { toId, validateCategoryIds, validateShareRequest } from '../domain/validation.js';

/**
 * @param {{ shares: import('./ports.js').ShareRepository, users: import('./ports.js').UserRepository,
 *   now: () => Date }} deps
 */
export function shareUseCases({ shares, users, now }) {
  // 조건부 UPDATE가 0행일 때만 원인을 읽는다(N-07)
  async function explain(action, shareId, userId) {
    assertShareTransition(action, await shares.findById(shareId), userId); // 404 또는 409
    throw new ConflictError(); // 읽는 사이에 상태가 바뀐 경우
  }

  const change = (action) => async (userId, shareId) => {
    const id = toId(shareId);
    const transition = SHARE_TRANSITIONS[action];
    if (!(await shares.changeStatus(id, userId, transition))) await explain(action, id, userId);
    console.info(`[share] 상태 변경 userId=${userId} shareId=${id} status=${transition.to}`);
  };

  const setCategories = (action, label) => async (userId, shareId, input) => {
    const { categoryIds } = validateCategoryIds(input);
    const id = toId(shareId);
    if (!(await shares.changeStatusWithCategories(id, userId, SHARE_TRANSITIONS[action], categoryIds))) {
      await explain(action, id, userId);
    }
    console.info(`[share] ${label} userId=${userId} shareId=${id} categoryIds=${categoryIds}`);
  };

  return {
    async list(userId) {
      const rows = await shares.listFor(userId);
      const names = displayNames(await shares.listCounterparts(userId), koreaNow(now()).date);
      const view = (side, other) => rows.filter((s) => s[side] === userId).map((s) => ({
        id: s.id,
        displayName: names.get(s[other]),
        message: s.message,
        status: s.status,
        sharedCategories: sortCategories(s.sharedCategories).map(({ id, name }) => ({ id, name })),
      }));
      return { received: view('ownerId', 'subscriberId'), sent: view('subscriberId', 'ownerId') };
    },
    async request(userId, input) {
      const { loginId, message } = validateShareRequest(input);
      const owner = await users.findByLoginId(loginId);
      if (!owner) throw new InputError({ loginId: 'user_not_found' });
      if (owner.id === userId) throw new InputError({ loginId: 'self_request' });
      const shareId = await shares.create({ subscriberId: userId, ownerId: owner.id, message, requestedAt: now() });
      console.info(`[share] 요청 userId=${userId} shareId=${shareId} ownerId=${owner.id}`);
    },
    cancel: change('cancel'),
    reject: change('reject'),
    stop: change('stop'),
    unsubscribe: change('unsubscribe'),
    approve: setCategories('approve', '승인'),
    changeCategories: setCategories('changeCategories', '카테고리 변경'),
  };
}
