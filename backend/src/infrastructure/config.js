import { createPrivateKey } from 'node:crypto';

// 여기서 던지는 문구에는 값을 넣지 않는다.
const fail = (reason) => {
  throw new Error(reason);
};

const positiveInteger = (value) =>
  (/^[1-9]\d*$/.test(value) ? Number(value) : fail('1 이상의 정수여야 합니다'));

const PARSERS = {
  NODE_ENV: (v) =>
    (v === 'development' || v === 'production' ? v : fail('development 또는 production이어야 합니다')),
  PORT: (v) => (/^\d+$/.test(v) && v >= 1 && v <= 65535 ? Number(v) : fail('1~65535의 정수여야 합니다')),
  DATABASE_URL: (v) => {
    const url = URL.parse(v);
    return url && ['postgres:', 'postgresql:'].includes(url.protocol) && url.pathname.length > 1
      ? v
      : fail('DB 이름이 있는 postgres:// 주소여야 합니다');
  },
  JWT_PRIVATE_JWK: (v) => {
    try {
      const key = JSON.parse(v);
      const filled = (s) => typeof s === 'string' && s !== '';
      if (key.kty === 'EC' && key.crv === 'P-256' && filled(key.kid) && filled(key.d)) {
        createPrivateKey({ key, format: 'jwk' });
        return key;
      }
    } catch {
      // 원래 message에는 값이 들어갈 수 있어 옮기지 않는다
    }
    return fail('kid가 있는 P-256 개인 키 JWK(JSON)여야 합니다');
  },
  JWT_ISSUER: (v) => v,
  ACCESS_TOKEN_TTL_MINUTES: positiveInteger,
  REFRESH_TOKEN_TTL_DAYS: positiveInteger,
  CORS_ORIGIN: (v) =>
    (URL.parse(v)?.origin === v ? v : fail('경로와 끝의 /가 없는 출처(origin)여야 합니다')),
};

/**
 * 환경 변수 8개를 읽고 확인한다. process.env를 읽는 유일한 곳이다(O-01).
 * @param {Record<string, string|undefined>} [env=process.env]
 * @returns {{
 *   nodeEnv: 'development'|'production', port: number, databaseUrl: string,
 *   jwtPrivateJwk: object, jwtIssuer: string,
 *   accessTokenTtlMinutes: number, refreshTokenTtlDays: number, corsOrigin: string }}
 * @throws {Error} 문제가 하나라도 있으면. 문제가 있는 변수 이름과 이유를 한 줄씩 담는다.
 */
export function readConfig(env = process.env) {
  const values = {};
  const problems = [];
  for (const [name, parse] of Object.entries(PARSERS)) {
    try {
      if (!env[name]?.trim()) fail('값이 없습니다');
      values[name] = parse(env[name]);
    } catch (error) {
      problems.push(`${name}: ${error.message}`);
    }
  }
  const minutes = values.ACCESS_TOKEN_TTL_MINUTES;
  const days = values.REFRESH_TOKEN_TTL_DAYS;
  if (minutes >= days * 1440) {
    problems.push('ACCESS_TOKEN_TTL_MINUTES: REFRESH_TOKEN_TTL_DAYS보다 짧아야 합니다');
  }
  if (problems.length) throw new Error(problems.join('\n'));

  return {
    nodeEnv: values.NODE_ENV,
    port: values.PORT,
    databaseUrl: values.DATABASE_URL,
    jwtPrivateJwk: values.JWT_PRIVATE_JWK,
    jwtIssuer: values.JWT_ISSUER,
    accessTokenTtlMinutes: minutes,
    refreshTokenTtlDays: days,
    corsOrigin: values.CORS_ORIGIN,
  };
}
