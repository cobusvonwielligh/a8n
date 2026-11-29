import { Injectable } from '@nestjs/common';

export interface AuditEvent { actor: string; action: string; at: Date }

@Injectable()
export class AuditLogService {
  private readonly events: AuditEvent[] = [];

  record(event: AuditEvent): void {
    this.events.push(event);
  }

  recordPaymentEvent(actor: string, paymentId: string): void {
    this.record({ actor, action: 'payment:' + paymentId, at: new Date() });
  }
}
