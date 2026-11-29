import { Injectable } from '@nestjs/common';

export interface PaymentReceipt {
  id: string;
  amount: number;
  currency: string;
  approved: boolean;
}

@Injectable()
export class PaymentsService {
  async charge(amount: number, currency: string, customerId: string): Promise<PaymentReceipt> {
    return { id: customerId + ':' + amount, amount, currency, approved: amount > 0 };
  }

  async refund(paymentId: string): Promise<void> {
    void paymentId;
  }
}
