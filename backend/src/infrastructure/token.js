import { createHash, createPrivateKey, createPublicKey, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';

const AUDIENCE = 'mcalendar-api';

/** 액세스 토큰(ES256 JWT)과 리프레시 토큰(O-03, O-11) */
export function createTokens({ jwtPrivateJwk, jwtIssuer, accessTokenTtlMinutes, refreshTokenTtlDays }) {
  const privateKey = createPrivateKey({ key: jwtPrivateJwk, format: 'jwk' });
  const publicKey = createPublicKey(privateKey);
  const hashRefreshToken = (refreshToken) => createHash('sha256').update(refreshToken).digest();

  return {
    issueAccessToken(userId, now, refreshExpiresAt) {
      const iat = Math.floor(now / 1000);
      const exp = Math.min(iat + accessTokenTtlMinutes * 60, Math.floor(refreshExpiresAt / 1000));
      return new SignJWT({ iss: jwtIssuer, aud: AUDIENCE, sub: String(userId), iat, exp })
        .setProtectedHeader({ alg: 'ES256', kid: jwtPrivateJwk.kid })
        .sign(privateKey);
    },
    async verifyAccessToken(token, now) {
      try {
        const { payload } = await jwtVerify(token, publicKey, {
          algorithms: ['ES256'], issuer: jwtIssuer, audience: AUDIENCE,
          requiredClaims: ['sub', 'exp'], currentDate: now,
        });
        return Number(payload.sub);
      } catch {
        // 오류 객체에 토큰 내용이 들어 있어 남기지 않는다
        return null;
      }
    },
    createRefreshToken(now) {
      const refreshToken = randomBytes(32).toString('base64url');
      return {
        refreshToken,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: new Date(now.getTime() + refreshTokenTtlDays * 86_400_000),
      };
    },
    hashRefreshToken,
  };
}
