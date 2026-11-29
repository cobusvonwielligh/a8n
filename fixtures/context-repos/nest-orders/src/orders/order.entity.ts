export enum OrderStatus { Pending = 'PENDING', Paid = 'PAID', Cancelled = 'CANCELLED', Completed = 'COMPLETED' }

export interface OrderLine { sku: string; quantity: number; unitPriceCents: number }

export interface Order {
  id: string;
  customerId: string;
  lines: OrderLine[];
  totalCents: number;
  discountCents: number;
  status: OrderStatus;
  paymentId?: string;
}
