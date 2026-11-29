import { IsInt, IsString, Min } from 'class-validator';

export class RefundDto {
  @IsString() paymentId!: string;
  @IsInt() @Min(1) amountCents!: number;
  @IsString() reason!: string;
}
