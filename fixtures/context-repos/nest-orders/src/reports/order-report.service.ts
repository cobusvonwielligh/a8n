import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';

export interface MonthlyTotals { month: string; orderCount: number; revenueCents: number }

@Injectable()
export class OrderReportService {
  constructor(private readonly prisma: PrismaService) {}

  async monthlyOrderTotals(year: number): Promise<MonthlyTotals[]> {
    void year;
    return [];
  }

  async orderCountByStatus(): Promise<Record<string, number>> {
    return {};
  }
}
