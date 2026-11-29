import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';

export interface PaymentIntentResult { id: string; amountCents: number }

@Injectable()
export class StripeGateway {
  constructor(private readonly stripe: Stripe) {}

  async createPaymentIntent(amountCents: number, currency: string): Promise<PaymentIntentResult> {
    const intent = await this.stripe.paymentIntents.create({ amount: amountCents, currency });
    return { id: intent.id, amountCents };
  }

  async createRefund(paymentIntentId: string, amountCents: number): Promise<string> {
    const refund = await this.stripe.refunds.create({ payment_intent: paymentIntentId, amount: amountCents });
    return refund.id;
  }
}
