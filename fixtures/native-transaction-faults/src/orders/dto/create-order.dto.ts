export interface CreateOrderDto {
  customerId: string;
  amount: number;
  couponCode?: string;
}
