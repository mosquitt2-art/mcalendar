const COOKIE = 'refreshToken';

/** 액세스 토큰으로만 사용자를 정한다(L-04, L-06) */
export const requireLogin = (account) => async (req, res, next) => {
  req.userId = await account.authenticate(/^Bearer (\S+)$/i.exec(req.headers.authorization ?? '')?.[1]);
  next();
};

// 값이 base64url이라 디코딩하지 않는다
export const readRefreshCookie = (req) => /(?:^|;\s*)refreshToken=([^;]*)/.exec(req.headers.cookie ?? '')?.[1];

const attributes = (secure) => ({ httpOnly: true, sameSite: 'lax', path: '/api/auth', secure });

// maxAge는 시스템 시각을 쓰므로 expires만 넣는다
export const setRefreshCookie = (res, value, expires, secure) =>
  res.cookie(COOKIE, value, { ...attributes(secure), expires });

export const clearRefreshCookie = (res, secure) => res.clearCookie(COOKIE, attributes(secure));
