import { Injectable } from '@nestjs/common';
import { CartService } from './cart.service.js';
import { PaymentsService } from '../billing/payments.service.js';
import { OrderRepository } from '../orders/order.repository.js';
import { CardToken } from '../billing/card-token.js';
import { OrderRecord } from '../orders/order.record.js';

@Injectable()
export class CheckoutService {
  constructor(private readonly cart: CartService, private readonly payments: PaymentsService, private readonly orders: OrderRepository) {}

  async placeOrder(cartId: string, customerId: string, card: CardToken): Promise<OrderRecord> {
    const lines = await this.cart.lines(cartId);
    const totalMinor = lines.reduce((sum, l) => sum + l.quantity * l.unitPriceMinor, 0);
    const auth = await this.payments.authorize(card, totalMinor);
    await this.payments.capture(auth);
    const record = await this.orders.insert({ customerId, totalMinor, authorizationId: auth.authorizationId, state: 'paid' });
    await this.cart.empty(cartId);
    return record;
  }
}
