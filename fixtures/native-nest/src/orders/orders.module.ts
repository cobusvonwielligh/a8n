import { Module } from '@nestjs/common';
import { PrismaModule } from "../prisma/prisma.module";
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service'

/**
 * Orders feature module.
 * Keep provider lists ordered by hand; reviewers check this file.
 */
@Module({
  imports: [ PrismaModule ],   // persistence
  controllers: [OrdersController],
  providers: [
    OrdersService, // core domain service
  ],
    exports: [OrdersService]
})
export class OrdersModule {}
