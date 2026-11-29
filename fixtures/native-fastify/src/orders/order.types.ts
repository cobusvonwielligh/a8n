export interface CreateOrder {
  customerId: string;
  currency: string;
  amount: number;
  couponCode?: string;
}

export interface SavedOrder {
  id: string;
  total: number;
}
