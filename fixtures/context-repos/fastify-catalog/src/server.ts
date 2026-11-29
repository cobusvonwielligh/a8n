import Fastify from 'fastify';
import { productRoutes } from './routes/products.js';
import { reviewRoutes } from './routes/reviews.js';
import { healthRoutes } from './routes/health.js';

export async function buildServer() {
  const app = Fastify({ logger: true });
  await app.register(productRoutes, { prefix: '/products' });
  await app.register(reviewRoutes, { prefix: '/reviews' });
  await app.register(healthRoutes);
  return app;
}
