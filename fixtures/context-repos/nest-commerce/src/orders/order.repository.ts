import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { OrderRecord } from './order.record.js';

@Injectable()
export class OrderRepository {
  constructor(private readonly prisma: PrismaService) {}

  async insert(record: Omit<OrderRecord, 'id'>): Promise<OrderRecord> {
    const row = await this.prisma.order.create({ data: record });
    return { ...record, id: row.id };
  }

  async markShipped(id: string): Promise<void> {
    await this.prisma.order.update({ where: { id }, data: { state: 'shipped' } });
  }
}
