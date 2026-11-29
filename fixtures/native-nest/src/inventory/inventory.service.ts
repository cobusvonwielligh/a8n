import { Injectable } from '@nestjs/common';

@Injectable()
export class InventoryService {
  async reserve(sku: string, quantity: number): Promise<{ reservationId: string }> {
    return { reservationId: sku + ':' + quantity };
  }
}
