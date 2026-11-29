import { Module } from '@nestjs/common';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { PrismaModule } from './database/prisma.module.js';
import { UsersModule } from './users/users.module.js';

@Module({ imports: [PrismaModule, OrdersModule, PaymentsModule, InventoryModule, UsersModule] })
export class AppModule {}
