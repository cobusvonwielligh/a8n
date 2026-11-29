import { Injectable } from '@nestjs/common';
import { CardToken } from './card.js';

@Injectable()
export class AcquirerClient {
  async submit(token: CardToken, amountMinor: number, intent: 'auth' | 'capture'): Promise<string> {
    return token.tokenId + ':' + amountMinor + ':' + intent;
  }
}
