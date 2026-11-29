import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { CreateOrderDto } from './dto/create-order.dto.js';
import { Order, OrderStatus } from './order.entity.js';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly inventory: InventoryService,
  ) {}

  validateOrder(dto: CreateOrderDto): void {
    if (!dto.items.length) throw new BadRequestException('empty order');
  }

  applyDiscount(order: Order, couponCode?: string): Order {
    const discountCents = couponCode ? Math.round(order.totalCents * 0.1) : 0;
    return { ...order, discountCents, totalCents: order.totalCents - discountCents };
  }

  async placeOrder(dto: CreateOrderDto): Promise<Order> {
    this.validateOrder(dto);
    await this.inventory.reserve(dto.items);
    const draft = await this.prisma.order.create({ data: { customerId: dto.customerId } }) as Order;
    const priced = this.applyDiscount(draft, dto.couponCode);
    const receipt = await this.payments.charge(dto.customerId, priced.totalCents);
    return { ...priced, status: OrderStatus.Paid, paymentId: receipt.id };
  }

  async completeOrder(id: string): Promise<Order> {
    return await this.prisma.order.update({ where: { id }, data: { status: OrderStatus.Completed } }) as Order;
  }

  async cancelOrder(id: string): Promise<Order> {
    const order = await this.prisma.order.findUnique({ where: { id } }) as Order;
    if (order.paymentId) await this.payments.refund(order.paymentId, order.totalCents);
    await this.inventory.release(order.lines);
    return { ...order, status: OrderStatus.Cancelled };
  }

  async findOrder(id: string): Promise<Order | null> {
    return await this.prisma.order.findUnique({ where: { id } }) as Order | null;
  }
}
