import { Module } from '@nestjs/common';
import { InventoryModule } from './inventory/inventory.module';
import { OrdersModule } from './orders/orders.module';
import { PaymentsModule } from './payments/payments.module';

@Module({ imports: [OrdersModule, PaymentsModule, InventoryModule] })
export class AppModule {}
