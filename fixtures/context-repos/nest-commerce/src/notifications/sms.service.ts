import { Injectable } from '@nestjs/common';

@Injectable()
export class SmsService {
  async text(phoneNumber: string, body: string): Promise<void> {
    void phoneNumber; void body;
  }
}
