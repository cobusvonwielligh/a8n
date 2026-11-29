import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

export interface PickList { orderId: string; skus: string[] }

@Injectable()
export class WarehouseService {
  constructor(private readonly prisma: PrismaService) {}

  async pickItems(orderId: string): Promise<PickList> {
    return { orderId, skus: [] };
  }
}
