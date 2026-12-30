import express from 'express';

export function shareRoutes(shares) {
  const router = express.Router();
  router.get('/', async (req, res) => {
    res.json(await shares.list(req.userId));
  });
  router.post('/', async (req, res) => {
    await shares.request(req.userId, req.body);
    res.status(204).end();
  });
  for (const action of ['cancel', 'approve', 'reject', 'stop', 'unsubscribe']) {
    router.post(`/:shareId/${action}`, async (req, res) => {
      await shares[action](req.userId, req.params.shareId, req.body);
      res.status(204).end();
    });
  }
  router.put('/:shareId/categories', async (req, res) => {
    await shares.changeCategories(req.userId, req.params.shareId, req.body);
    res.status(204).end();
  });
  return router;
}
