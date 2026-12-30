import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
// shortcut: 매개변수가 상수다. 값을 바꿀 때는 저장된 해시와 구분할 표시를 더한다
const OPTIONS = { N: 16384, r: 8, p: 5 };

// 없는 식별자도 같은 계산을 해서 응답 시간이 같게 한다. 이 값과 맞는 비밀번호는 없다
const DUMMY = `${randomBytes(16).toString('base64')}:${randomBytes(32).toString('base64')}`;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 32, OPTIONS);
  return `${salt.toString('base64')}:${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [salt, hash] = (stored ?? DUMMY).split(':').map((part) => Buffer.from(part, 'base64'));
  return timingSafeEqual(await derive(password, salt, 32, OPTIONS), hash);
}
