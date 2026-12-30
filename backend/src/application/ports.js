// 유스케이스가 받는 의존성의 모양(L-14). 실행되는 코드는 없다.
// Schedule: { id, ownerId, categoryId, title, startDate, endDate, startTime, endTime,
//             repeatType, repeatDay, repeatMonth, repeatUntil, isCompleted }

/** @typedef UserRepository  createUserRepository(db)
 * create({ loginId, passwordHash, name, birthDate }) → Promise<number>  사용자 ID. '기본'도 함께 만든다
 *   @throws ConflictError({ loginId: 'login_id_taken' }), InputError({ loginId: 'login_id_has_space' })
 * findByLoginId(loginId) → Promise<{ id, passwordHash }|null>
 * findById(userId) → Promise<{ id, name }|null>
 * saveRefreshToken({ userId, tokenHash, expiresAt, now }) → Promise<void>  그 사용자의 만료된 토큰도 지운다
 * findRefreshToken(tokenHash, now) → Promise<{ userId, expiresAt: Date }|null>  만료됐으면 null
 * deleteRefreshToken(tokenHash) → Promise<number|null>  지운 토큰의 사용자 ID
 */

/** @typedef CategoryRepository  createCategoryRepository(db)
 * listOwned(ownerId) → Promise<{ id, name, isDefault }[]>  순서 없음
 * listVisible(viewerId) → Promise<{ id, ownerId, ownerName, name, isDefault }[]>  순서 없음(L-05)
 * create(ownerId, name) → Promise<number>             @throws ConflictError({ name: 'category_name_taken' })
 * rename(ownerId, categoryId, name) → Promise<void>   @throws NotFoundError, 위와 같은 ConflictError
 * remove(ownerId, categoryId) → Promise<number>  '기본'으로 옮긴 일정 수   @throws NotFoundError
 */

/** @typedef ScheduleRepository  createScheduleRepository(db)
 * VisibleSchedule = Schedule & { ownerName, categoryName }
 * create(ownerId, fields) → Promise<number>  일정 ID. fields.categoryId가 null이면 '기본'   @throws NotFoundError
 * findOwned(ownerId, scheduleId) → Promise<Schedule|null>
 * update(ownerId, scheduleId, fields) → Promise<void>   @throws NotFoundError
 * move(before: Schedule, after) → Promise<boolean>  before에서 바뀌었으면 false. after는 moveSchedule의 결과
 * setCompletion(ownerId, scheduleId, isCompleted) → Promise<boolean>
 * remove(ownerId, scheduleId) → Promise<boolean>
 * listVisible(viewerId) → Promise<VisibleSchedule[]>
 * findVisible(viewerId, scheduleId) → Promise<VisibleSchedule|null>
 */

/** @typedef ShareRepository  createShareRepository(db)
 * create({ subscriberId, ownerId, message, requestedAt }) → Promise<number>
 *   @throws ConflictError({ loginId: 'already_requested'|'already_active'|'canceled_before' })
 * changeStatus(shareId, userId, transition) → Promise<boolean>
 * changeStatusWithCategories(shareId, userId, transition, categoryIds) → Promise<boolean>
 *   @throws NotFoundError  고를 수 없는 카테고리
 * findById(shareId) → Promise<{ subscriberId, ownerId, status }|null>  실패 원인을 가릴 때만 쓴다
 * listFor(userId) → Promise<{ id, subscriberId, ownerId, message, status, sharedCategories: { id, name }[] }[]>
 *   최근 요청순
 * listCounterparts(userId) → Promise<{ id, loginId, name, birthDate, isActiveOwner: boolean }[]>
 *   공유 관계(방향과 상태 모두 무관)가 있는 상대. isActiveOwner는 지금 나에게 공유 중인지
 */

/** @typedef Passwords
 * hashPassword(password) → Promise<string>
 * verifyPassword(password, stored: string|null) → Promise<boolean>  null이면 같은 시간을 쓰고 false
 */

/** @typedef Tokens  createTokens(config)
 * issueAccessToken(userId, now, refreshExpiresAt) → Promise<string>
 * verifyAccessToken(token, now) → Promise<number|null>  사용자 ID
 * createRefreshToken(now) → { refreshToken: string, tokenHash: Buffer, expiresAt: Date }
 * hashRefreshToken(refreshToken) → Buffer
 */

export {};
