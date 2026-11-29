import { Injectable } from '@nestjs/common';
import { StripeGateway } from './stripe.gateway.js';
import { RefundDto } from './dto/refund.dto.js';

export interface ChargeReceipt { id: string; amountCents: number }

@Injectable()
export class PaymentsService {
  constructor(private readonly gateway: StripeGateway) {}

  async charge(customerId: string, amountCents: number): Promise<ChargeReceipt> {
    const intent = await this.gateway.createPaymentIntent(amountCents, 'usd');
    return { id: intent.id, amountCents };
  }

  async refund(paymentId: string, amountCents: number): Promise<string> {
    return this.gateway.createRefund(paymentId, amountCents);
  }

  async refundWithReason(dto: RefundDto): Promise<string> {
    return this.refund(dto.paymentId, dto.amountCents);
  }
}
