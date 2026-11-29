import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createOrderHandler } from './dist/orders/create-order.handler.js';
import { OrdersRepository } from './dist/orders/orders.repository.js';
import { PricingService } from './dist/pricing/pricing.service.js';

const app = new Hono();
const parse = body => {
  const value = body;
  if (!value || typeof value !== 'object' ||
      typeof value.customerId !== 'string' ||
      typeof value.currency !== 'string' ||
      typeof value.amount !== 'number' ||
      (value.couponCode !== undefined && typeof value.couponCode !== 'string')) {
    throw Object.assign(new Error('invalid order body'), { statusCode: 400 });
  }
  return value;
};

app.get('/health', c => c.text('ok'));
app.post('/orders', createOrderHandler({
  pricing: new PricingService(),
  orders: new OrdersRepository(),
}, parse));
app.onError((error, c) => {
  const status = error instanceof SyntaxError || error.statusCode === 400 ? 400 : 500;
  return c.json({ error: status === 400 ? 'invalid order body' : 'service unavailable' }, status);
});

serve({
  fetch: app.fetch,
  hostname: '127.0.0.1',
  port: Number(process.env.PORT),
}, info => console.log(JSON.stringify({ event: 'listening', port: info.port })));
