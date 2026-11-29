import { IsArray, IsInt, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class OrderItemDto {
  @IsString() sku!: string;
  @IsInt() @Min(1) quantity!: number;
}

export class CreateOrderDto {
  @IsString() customerId!: string;
  @IsArray() @ValidateNested({ each: true }) items!: OrderItemDto[];
  @IsOptional() @IsString() couponCode?: string;
}
