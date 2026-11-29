export class OrderItemDto {
  sku!: string;
  quantity!: number;
  unitPrice!: number;
}

export class CreateOrderDto {
  customerId!: string;
  currency!: string;
  items!: OrderItemDto[];
  couponCode?: string;
}
