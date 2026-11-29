import { apiFetch } from './client';
import type { CartLine } from '../types/product';

export interface CheckoutResult { orderId: string; totalCents: number }

export function submitCheckout(lines: CartLine[], shippingAddress: string): Promise<CheckoutResult> {
  return apiFetch<CheckoutResult>('/checkout', { method: 'POST', body: JSON.stringify({ lines, shippingAddress }) });
}
