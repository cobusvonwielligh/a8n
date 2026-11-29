import { Module } from '@nestjs/common';
import { PaymentsService } from './payments.service.js';
import { AcquirerClient } from './acquirer.client.js';

@Module({ providers: [PaymentsService, AcquirerClient], exports: [PaymentsService] })
export class BillingModule {}
