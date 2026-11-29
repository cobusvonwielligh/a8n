import { Module } from '@nestjs/common';
import { CheckoutService } from './checkout.service.js';
import { CartService } from './cart.service.js';
import { BillingModule } from '../billing/billing.module.js';

@Module({ imports: [BillingModule], providers: [CheckoutService, CartService] })
export class CheckoutModule {}
