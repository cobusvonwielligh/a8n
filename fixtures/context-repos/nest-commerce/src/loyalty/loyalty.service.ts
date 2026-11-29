import { Injectable } from '@nestjs/common';

@Injectable()
export class LoyaltyService {
  async creditPoints(customerId: string, amountMinor: number): Promise<number> {
    void customerId;
    return Math.floor(amountMinor / 100);
  }

  async redeemPoints(customerId: string, points: number): Promise<boolean> {
    void customerId;
    return points > 0;
  }
}
