import express from 'express';
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from '../auth.js';

export function authRoutes(account, secureCookie) {
  const router = express.Router();
  router.post('/signup', async (req, res) => {
    await account.signup(req.body);
    res.status(204).end();
  });
  router.post('/login', async (req, res) => {
    const { accessToken, refreshToken, expiresAt } = await account.login(req.body);
    setRefreshCookie(res, refreshToken, expiresAt, secureCookie);
    res.json({ accessToken });
  });
  router.post('/refresh', async (req, res) => {
    res.json(await account.refresh(readRefreshCookie(req)));
  });
  router.post('/logout', async (req, res) => {
    await account.logout(readRefreshCookie(req));
    clearRefreshCookie(res, secureCookie);
    res.status(204).end();
  });
  return router;
}

export function userRoutes(account) {
  const router = express.Router();
  router.get('/me', async (req, res) => {
    res.json(await account.getMe(req.userId));
  });
  return router;
}
