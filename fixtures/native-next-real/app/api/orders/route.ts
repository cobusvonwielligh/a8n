import { createOrderHandler } from '../../../src/orders/create-order.handler';
import type { CreateOrder } from '../../../src/orders/order.types';
import { OrdersRepository } from '../../../src/orders/orders.repository';
import { PricingService } from '../../../src/pricing/pricing.service';

const generated = createOrderHandler({
  pricing: new PricingService(),
  orders: new OrdersRepository(),
}, (body: unknown) => {
  const value = body as Partial<CreateOrder> | null;
  if (!value || typeof value.customerId !== 'string' ||
      typeof value.currency !== 'string' ||
      typeof value.amount !== 'number' ||
      (value.couponCode !== undefined && typeof value.couponCode !== 'string')) {
    throw Object.assign(new Error('invalid order body'), { statusCode: 400 });
  }
  return value as CreateOrder;
});

export async function POST(request: Request) {
  try {
    return await generated(request);
  } catch (error) {
    const status = error instanceof SyntaxError ||
      (error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 400)
      ? 400
      : 500;
    return Response.json(
      { error: status === 400 ? 'invalid order body' : 'service unavailable' },
      { status },
    );
  }
}
