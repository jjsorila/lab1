import express from 'express';
import { createProductController } from './controllers/productController.js';
import { createProductRoutes } from './routes/productRoutes.js';
export function createApp({ productService }) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/products', createProductRoutes(createProductController({ productService })));
  app.use((_req, res) => res.status(404).json({ error: 'Route not found.' }));
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.status ? error.message : 'Inventory database request failed.' }));
  return app;
}
