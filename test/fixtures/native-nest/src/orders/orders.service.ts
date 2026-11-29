import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { Order, PricedOrder, ValidatedOrder } from './order.entity';
import { PaymentReceipt } from '../payments/payments.service';

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async validate(dto: CreateOrderDto): Promise<ValidatedOrder> {
    if (!dto.items.length) throw new Error('Order has no items');
    const lines = dto.items.map((i) => ({ sku: i.sku, quantity: i.quantity, unitPrice: i.unitPrice }));
    return { customerId: dto.customerId, currency: dto.currency, lines, subtotal: this.subtotal(lines) };
  }

  async applyDiscount(order: ValidatedOrder, couponCode?: string): Promise<PricedOrder> {
    const discount = couponCode === 'SAVE10' ? Math.round(order.subtotal * 10) / 100 : 0;
    return { ...order, discount, total: order.subtotal - discount };
  }

  async complete(order: PricedOrder, payment: PaymentReceipt): Promise<Order> {
    const record = await this.prisma.order.create({
      data: { customerId: order.customerId, total: order.total, status: 'completed', paymentId: payment.id },
    });
    return { id: record.id, customerId: record.customerId, total: record.total, status: 'completed', paymentId: record.paymentId };
  }

  isPriority(order: PricedOrder): boolean {
    return order.total >= 1000;
  }

  private subtotal(lines: { quantity: number; unitPrice: number }[]): number {
    return lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);
  }

  static label(order: Order): string {
    return order.id;
  }
}
