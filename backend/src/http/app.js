import express from 'express';
import { InputError, NotFoundError } from '../domain/errors.js';
import { apiDocs } from './api-docs.js';
import { requireLogin } from './auth.js';
import { toErrorResponse } from './messages.js';
import { authRoutes, userRoutes } from './routes/account.js';
import { categoryRoutes } from './routes/categories.js';
import { scheduleRoutes } from './routes/schedules.js';
import { shareRoutes } from './routes/shares.js';

const isRead = (req) => req.method === 'GET' || req.method === 'HEAD';
const unsupported = () => Object.assign(new Error('JSON이 아닌 요청'), { status: 415 });

const readBody = [
  express.json({ verify: (req, res, buffer) => { req.rawLength = buffer.length; } }),
  (req, res, next) => {
    if (!isRead(req)) {
      // 길이가 0인 chunked 본문은 읽어 봐야 안다
      if (req.rawLength === 0) throw unsupported();
      if (Array.isArray(req.body)) throw new InputError();
    }
    next();
  },
];

// 값은 ID, 상태, 오류 코드만 남긴다(O-09)
function logError(error, status, req) {
  const user = req.userId === undefined ? '' : ` userId=${req.userId}`;
  const request = `method=${req.method} path=${req.originalUrl.split('?')[0]}${user}`;
  if (status < 500) {
    const fields = Object.entries(error.fields ?? {}).map(([name, code]) => `${name}:${code}`);
    console.info(`[http] 거부 status=${status} ${request}${fields.length ? ` fields=${fields}` : ''}`);
    return;
  }
  // pg의 message와 detail에는 입력값이 들어갈 수 있다
  const message = error?.code ? '' : ` message=${error?.message}`;
  const stack = String(error?.stack).split('\n').filter((line) => line.trim().startsWith('at ')).join('\n');
  console.error(`[http] 오류 status=500 ${request} name=${error?.name} code=${error?.code}`
    + ` constraint=${error?.constraint}${message}\n${stack}`);
}

export function createApp({ account, categories, schedules, shares, isDatabaseConnected, corsOrigin, secureCookie, showApiDocs }) {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', Vary: 'Origin' });
    const allowed = req.headers.origin === corsOrigin;
    if (allowed) {
      res.set({ 'Access-Control-Allow-Origin': corsOrigin, 'Access-Control-Allow-Credentials': 'true' });
    }
    if (req.method === 'OPTIONS') {
      if (allowed) {
        res.set({
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        });
      }
      res.status(204).end();
      return;
    }
    if (!isRead(req) && (!req.is('application/json') || req.headers['content-length'] === '0')) {
      throw unsupported();
    }
    next();
  });

  if (showApiDocs) app.use('/api-docs', apiDocs());
  app.get('/api/health', async (req, res) => {
    const connected = await isDatabaseConnected();
    const status = connected ? 'ok' : 'error';
    res.status(connected ? 200 : 503).json({ status, databases: { postgresql: status } });
  });
  app.use('/api/auth', readBody, authRoutes(account, secureCookie));
  // 본문은 로그인 검사 뒤에 읽는다. 깨진 본문보다 401이 먼저다
  app.use('/api', requireLogin(account), readBody);
  app.use('/api/users', userRoutes(account));
  app.use('/api/categories', categoryRoutes(categories));
  app.use('/api/shares', shareRoutes(shares));
  app.use('/api', scheduleRoutes(schedules));

  app.use(() => {
    throw new NotFoundError();
  });
  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const { status, body } = toErrorResponse(error);
    res.status(status).json(body);
    logError(error, status, req);
  });
  return app;
}
