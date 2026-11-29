import { createTransport, type Transporter } from 'nodemailer';

export interface MailMessage { to: string; subject: string; text: string }

export class Mailer {
  private readonly transport: Transporter = createTransport({ jsonTransport: true });

  async send(message: MailMessage): Promise<void> {
    await this.transport.sendMail(message);
  }
}
