import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { OrderItemDto } from '../orders/dto/create-order.dto.js';

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async reserve(items: OrderItemDto[]): Promise<void> {
    for (const item of items) await this.prisma.stock.update({ where: { sku: item.sku }, data: { reserved: { increment: item.quantity } } });
  }

  async release(items: { sku: string; quantity: number }[]): Promise<void> {
    for (const item of items) await this.prisma.stock.update({ where: { sku: item.sku }, data: { reserved: { decrement: item.quantity } } });
  }

  async stockLevel(sku: string): Promise<number> {
    const row = await this.prisma.stock.findUnique({ where: { sku } });
    return row?.available ?? 0;
  }
}
