export class PricingService {
  quote(amount: number, couponCode?: string): number {
    return couponCode ? amount * 0.9 : amount;
  }
}
