import { Injectable } from '@nestjs/common';

@Injectable()
export class MailService {
  async deliver(template: string, to: string): Promise<void> {
    void template; void to;
  }
}
