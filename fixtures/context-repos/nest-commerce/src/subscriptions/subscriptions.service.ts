import { Injectable } from '@nestjs/common';

export interface Subscription { id: string; customerId: string; plan: string; renewsAt: Date }

@Injectable()
export class SubscriptionsService {
  async chargeRenewalFee(customerId: string, plan: string): Promise<number> {
    void customerId; void plan;
    return 0;
  }

  async cancelSubscription(subscriptionId: string): Promise<void> {
    void subscriptionId;
  }

  async renew(subscription: Subscription): Promise<Subscription> {
    return subscription;
  }
}
