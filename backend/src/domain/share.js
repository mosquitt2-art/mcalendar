import { ConflictError, NotFoundError } from './errors.js';

/** 허용된 전이와 당사자(5.2). 저장소가 UPDATE 조건으로 받는다(N-07). */
export const SHARE_TRANSITIONS = {
  approve: { by: 'owner', from: 'requested', to: 'active' },
  reject: { by: 'owner', from: 'requested', to: 'rejected' },
  cancel: { by: 'subscriber', from: 'requested', to: 'canceled' },
  changeCategories: { by: 'owner', from: 'active', to: 'active' },
  stop: { by: 'owner', from: 'active', to: 'stopped' },
  unsubscribe: { by: 'subscriber', from: 'active', to: 'unsubscribed' },
};

/**
 * @throws {NotFoundError} share가 없거나 당사자가 아님
 * @throws {ConflictError} 상태가 다름
 */
export function assertShareTransition(action, share, userId) {
  const { by, from } = SHARE_TRANSITIONS[action];
  if (!share || share[`${by}Id`] !== userId) throw new NotFoundError();
  if (share.status !== from) throw new ConflictError();
}
