import { Router } from 'express';
export function createProductRoutes(controller) {
  const router = Router();
  router.get('/', controller.list);
  router.get('/search', controller.search);
  router.get('/summary', controller.summary);
  router.get('/status/:status', controller.byStatus);
  return router;
}
