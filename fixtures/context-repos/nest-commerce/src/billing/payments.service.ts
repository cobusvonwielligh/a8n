import { Injectable } from '@nestjs/common';
import { AcquirerClient } from './acquirer.client.js';
import { Authorization, Capture, CardToken } from './card-token.js';

@Injectable()
export class PaymentsService {
  constructor(private readonly acquirer: AcquirerClient) {}

  async authorize(card: CardToken, amountMinor: number): Promise<Authorization> {
    const ref = await this.acquirer.submit(card, amountMinor, 'auth');
    return { authorizationId: ref, amountMinor, approved: true };
  }

  async capture(authorization: Authorization): Promise<Capture> {
    return { captureId: authorization.authorizationId + ':c', authorizationId: authorization.authorizationId };
  }

  async voidAuthorization(authorizationId: string): Promise<void> {
    void authorizationId;
  }
}
