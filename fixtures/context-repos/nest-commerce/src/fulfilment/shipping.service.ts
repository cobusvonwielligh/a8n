import { Injectable } from '@nestjs/common';
import { WarehouseService, PickList } from './warehouse.service.js';

export interface Parcel { trackingNumber: string; orderId: string }

@Injectable()
export class ShippingService {
  constructor(private readonly warehouse: WarehouseService) {}

  async dispatchParcel(picked: PickList): Promise<Parcel> {
    return { trackingNumber: 'T' + picked.orderId, orderId: picked.orderId };
  }

  async quoteShipping(weightGrams: number): Promise<number> {
    return Math.ceil(weightGrams / 500) * 300;
  }
}
