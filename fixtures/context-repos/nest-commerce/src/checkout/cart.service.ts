import { Injectable } from '@nestjs/common';

export interface CartLine { sku: string; quantity: number; unitPriceMinor: number }

@Injectable()
export class CartService {
  async lines(cartId: string): Promise<CartLine[]> {
    void cartId;
    return [];
  }

  async empty(cartId: string): Promise<void> {
    void cartId;
  }
}
