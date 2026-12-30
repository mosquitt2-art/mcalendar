import express from 'express';

export function categoryRoutes(categories) {
  const router = express.Router();
  router.get('/', async (req, res) => {
    res.json(await categories.list(req.userId));
  });
  router.post('/', async (req, res) => {
    await categories.create(req.userId, req.body);
    res.status(204).end();
  });
  router.put('/:categoryId', async (req, res) => {
    await categories.rename(req.userId, req.params.categoryId, req.body);
    res.status(204).end();
  });
  router.delete('/:categoryId', async (req, res) => {
    await categories.remove(req.userId, req.params.categoryId);
    res.status(204).end();
  });
  return router;
}
