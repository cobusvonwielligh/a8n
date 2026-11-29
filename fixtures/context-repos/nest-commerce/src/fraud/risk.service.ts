import { Injectable } from '@nestjs/common';

@Injectable()
export class RiskService {
  scoreCardRisk(cardLast4: string, amountMinor: number, customerId: string): number {
    void cardLast4; void customerId;
    return amountMinor > 100000 ? 0.9 : 0.1;
  }
}
