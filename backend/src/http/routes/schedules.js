import express from 'express';

export function scheduleRoutes(schedules) {
  const router = express.Router();
  router.get('/schedules', async (req, res) => {
    res.json(await schedules.list(req.userId, req.query));
  });
  router.post('/schedules', async (req, res) => {
    await schedules.create(req.userId, req.body);
    res.status(204).end();
  });
  router.get('/schedules/:scheduleId', async (req, res) => {
    res.json(await schedules.get(req.userId, req.params.scheduleId));
  });
  router.put('/schedules/:scheduleId', async (req, res) => {
    await schedules.update(req.userId, req.params.scheduleId, req.body);
    res.status(204).end();
  });
  router.delete('/schedules/:scheduleId', async (req, res) => {
    await schedules.remove(req.userId, req.params.scheduleId);
    res.status(204).end();
  });
  router.put('/schedules/:scheduleId/completion', async (req, res) => {
    await schedules.setCompletion(req.userId, req.params.scheduleId, req.body);
    res.status(204).end();
  });
  router.post('/schedules/:scheduleId/move', async (req, res) => {
    await schedules.move(req.userId, req.params.scheduleId, req.body);
    res.status(204).end();
  });
  router.get('/occurrences', async (req, res) => {
    res.json(await schedules.listOccurrences(req.userId, req.query));
  });
  router.get('/filter-options', async (req, res) => {
    res.json(await schedules.getFilterOptions(req.userId));
  });
  return router;
}
