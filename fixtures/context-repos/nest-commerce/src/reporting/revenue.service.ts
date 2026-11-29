import { Injectable } from '@nestjs/common';

@Injectable()
export class RevenueService {
  async dailyRevenue(day: Date): Promise<number> {
    void day;
    return 0;
  }

  async paymentsTotalForCustomer(customerId: string): Promise<number> {
    void customerId;
    return 0;
  }
}
