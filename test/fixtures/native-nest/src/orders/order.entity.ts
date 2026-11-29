export interface OrderLine {
  sku: string;
  quantity: number;
  unitPrice: number;
}

export interface ValidatedOrder {
  customerId: string;
  currency: string;
  lines: OrderLine[];
  subtotal: number;
}

export interface PricedOrder extends ValidatedOrder {
  discount: number;
  total: number;
}

export interface Order {
  id: string;
  customerId: string;
  total: number;
  status: 'completed' | 'pending';
  paymentId: string;
}
