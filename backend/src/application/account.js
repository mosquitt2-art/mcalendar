import { koreaNow } from '../domain/dates.js';
import { ownDisplayName } from '../domain/display-name.js';
import { InputError, UnauthenticatedError } from '../domain/errors.js';
import { validateLogin, validateSignup } from '../domain/validation.js';

/**
 * @param {{ users: import('./ports.js').UserRepository, passwords: import('./ports.js').Passwords,
 *   tokens: import('./ports.js').Tokens, now: () => Date }} deps
 */
export function accountUseCases({ users, passwords, tokens, now }) {
  return {
    async signup(input) {
      const { password, ...user } = validateSignup(input, koreaNow(now()).date);
      const userId = await users.create({ ...user, passwordHash: await passwords.hashPassword(password) });
      console.info(`[account] 가입 userId=${userId}`);
    },
    async login(input) {
      const { loginId, password } = validateLogin(input);
      const user = await users.findByLoginId(loginId);
      if (!(await passwords.verifyPassword(password, user?.passwordHash ?? null))) {
        throw new InputError({ password: 'invalid_credentials' });
      }
      const at = now();
      const { refreshToken, tokenHash, expiresAt } = tokens.createRefreshToken(at);
      await users.saveRefreshToken({ userId: user.id, tokenHash, expiresAt, now: at });
      const accessToken = await tokens.issueAccessToken(user.id, at, expiresAt);
      console.info(`[account] 로그인 userId=${user.id}`);
      return { accessToken, refreshToken, expiresAt };
    },
    async refresh(refreshToken) {
      const at = now();
      const found = refreshToken
        ? await users.findRefreshToken(tokens.hashRefreshToken(refreshToken), at)
        : null;
      if (!found) throw new UnauthenticatedError();
      const accessToken = await tokens.issueAccessToken(found.userId, at, found.expiresAt);
      console.info(`[account] 토큰 갱신 userId=${found.userId}`);
      return { accessToken };
    },
    async logout(refreshToken) {
      if (!refreshToken) return;
      const userId = await users.deleteRefreshToken(tokens.hashRefreshToken(refreshToken));
      if (userId !== null) console.info(`[account] 로그아웃 userId=${userId}`);
    },
    async authenticate(accessToken) {
      const userId = accessToken ? await tokens.verifyAccessToken(accessToken, now()) : null;
      if (userId === null) throw new UnauthenticatedError();
      return userId;
    },
    async getMe(userId) {
      const user = await users.findById(userId);
      // 개발 DB를 다시 만든 경우
      if (!user) throw new UnauthenticatedError();
      return { id: user.id, displayName: ownDisplayName(user.name) };
    },
  };
}
