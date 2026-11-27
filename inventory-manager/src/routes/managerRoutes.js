import { Router } from 'express';
export function createManagerRoutes(controller) {
  const router = Router();
  router.post('/chat', controller.chat);
  return router;
}
