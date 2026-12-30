import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readConfig } from '../src/infrastructure/config.js';

const jwk = (namedCurve = 'P-256', extra = { kid: 'k1' }) => ({
  ...generateKeyPairSync('ec', { namedCurve }).privateKey.export({ format: 'jwk' }),
  ...extra,
});
const key = jwk();
const PASSWORD = 'sup3rs3cretpw';
const valid = {
  NODE_ENV: 'production',
  PORT: '8080',
  DATABASE_URL: `postgres://app:${PASSWORD}@localhost:5432/mcalendar`,
  JWT_PRIVATE_JWK: JSON.stringify(key),
  JWT_ISSUER: 'https://api.example.com',
  ACCESS_TOKEN_TTL_MINUTES: '10',
  REFRESH_TOKEN_TTL_DAYS: '7',
  CORS_ORIGIN: 'https://app.example.com',
};

function messageOf(overrides) {
  try {
    readConfig({ ...valid, ...overrides });
  } catch (error) {
    assert.ok(error instanceof Error);
    return error.message;
  }
  assert.fail(`거부해야 한다: ${Object.keys(overrides).join(', ')}`);
}

test('올바른 8개는 타입을 바꿔 돌려준다', () => {
  assert.deepEqual(readConfig({ ...valid }), {
    nodeEnv: 'production',
    port: 8080,
    databaseUrl: valid.DATABASE_URL,
    jwtPrivateJwk: key,
    jwtIssuer: valid.JWT_ISSUER,
    accessTokenTtlMinutes: 10,
    refreshTokenTtlDays: 7,
    corsOrigin: valid.CORS_ORIGIN,
  });
});

test('인자를 생략하면 process.env를 읽는다', () => {
  assert.equal(readConfig().databaseUrl, process.env.DATABASE_URL);
});

for (const name of Object.keys(valid)) {
  for (const [label, value] of [['없음', undefined], ['빈 문자열', ''], ['공백', '   ']]) {
    test(`${name} ${label}이면 거부하고 이름을 알린다`, () => {
      assert.ok(messageOf({ [name]: value }).includes(name));
    });
  }
}

test('문제가 둘이면 둘 다 알린다', () => {
  const message = messageOf({ PORT: undefined, JWT_ISSUER: undefined });
  assert.ok(message.includes('PORT'));
  assert.ok(message.includes('JWT_ISSUER'));
});

const invalid = {
  NODE_ENV: ['prod', 'test', 'Production'],
  PORT: ['0', '65536', '-1', '80.5', 'abc'],
  DATABASE_URL: ['not a url', 'mysql://u:p@localhost/db', 'postgres://u:p@localhost:5432', 'postgres://u:p@localhost:5432/'],
  ACCESS_TOKEN_TTL_MINUTES: ['0', '-1', '1.5', 'abc', '10분'],
  REFRESH_TOKEN_TTL_DAYS: ['0', '-1', '1.5', 'abc'],
  CORS_ORIGIN: ['https://app.example.com/', 'https://app.example.com/path', '*', 'app.example.com'],
  JWT_PRIVATE_JWK: [
    'not json',
    '"string"',
    'null',
    JSON.stringify(jwk('P-256', {})),
    JSON.stringify(jwk('P-256', { kid: '' })),
    JSON.stringify(jwk('P-384')),
    JSON.stringify({ ...key, d: undefined }),
    JSON.stringify({ ...key, x: 'AAAA' }),
    JSON.stringify({ ...key, kty: 'RSA' }),
  ],
};
for (const [name, values] of Object.entries(invalid)) {
  values.forEach((value, i) => {
    test(`${name}의 잘못된 값 ${i}을 거부한다`, () => {
      assert.ok(messageOf({ [name]: value }).includes(name));
    });
  });
}

test('PORT의 양 끝과 postgresql 스킴, development를 받는다', () => {
  assert.equal(readConfig({ ...valid, PORT: '1' }).port, 1);
  assert.equal(readConfig({ ...valid, PORT: '65535' }).port, 65535);
  assert.doesNotThrow(() => readConfig({ ...valid, DATABASE_URL: 'postgresql://u:p@localhost/db' }));
  assert.equal(readConfig({ ...valid, NODE_ENV: 'development' }).nodeEnv, 'development');
});

test('액세스 토큰은 리프레시 토큰보다 짧아야 한다', () => {
  assert.ok(messageOf({ ACCESS_TOKEN_TTL_MINUTES: '1440', REFRESH_TOKEN_TTL_DAYS: '1' })
    .includes('ACCESS_TOKEN_TTL_MINUTES'));
  assert.ok(messageOf({ ACCESS_TOKEN_TTL_MINUTES: '1441', REFRESH_TOKEN_TTL_DAYS: '1' })
    .includes('ACCESS_TOKEN_TTL_MINUTES'));
  assert.equal(
    readConfig({ ...valid, ACCESS_TOKEN_TTL_MINUTES: '1439', REFRESH_TOKEN_TTL_DAYS: '1' })
      .accessTokenTtlMinutes,
    1439,
  );
});

test('message에 비밀값이 없다', () => {
  const cases = [
    { DATABASE_URL: `mysql://app:${PASSWORD}@localhost/db` },
    { DATABASE_URL: `postgres://app:${PASSWORD}@localhost:5432` },
    { DATABASE_URL: `app:${PASSWORD}` },
    { JWT_PRIVATE_JWK: `${key.d}` },
    { JWT_PRIVATE_JWK: `{"d":"${key.d}"` },
    { JWT_PRIVATE_JWK: JSON.stringify({ ...key, kid: '' }) },
    { JWT_PRIVATE_JWK: JSON.stringify({ ...key, x: 'AAAA' }) },
  ];
  for (const overrides of cases) {
    const message = messageOf(overrides);
    assert.ok(!message.includes(PASSWORD), 'DB 비밀번호가 message에 있다');
    // JSON.parse 오류는 값의 앞부분만 옮기므로 앞 8자로 확인한다
    assert.ok(!message.includes(key.d.slice(0, 8)), 'JWK의 d가 message에 있다');
  }
});
