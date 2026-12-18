import { Email } from "../../domain/value-objects/email.vo";
import { IMailService, SendMailOptions } from "../../domain/services/mail.service.interface";
import { MailQueue } from "./mail-queue";
import { otpMail, pinChangedMail, RenderedMail, welcomeMail } from "./mail-templates";

/** Ultimo resultado del correo, para /health (sin datos personales). */
export const mailStatus: { lastSentAt: string | null; lastError: string | null } = { lastSentAt: null, lastError: null };

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

/**
 * Correo transaccional WordHive (US-03, US-26) por SMTP desde Cloudflare
 * Workers (sockets TCP con `worker-mailer`; Node y nodemailer no existen ahi).
 * Todos los metodos encolan y regresan al instante: el registro o el cambio
 * de PIN nunca esperan al servidor SMTP. Los reintentos viven en MailQueue.
 */
export class SmtpMailService implements IMailService {
  constructor(
    private readonly smtp: SmtpConfig,
    private readonly queue: MailQueue = new MailQueue()
  ) {}

  async sendMail(options: SendMailOptions): Promise<void> {
    if (!this.smtp.host) {
      console.info(`[Mail] SMTP sin configurar, no se envia "${options.subject}" a ${options.to.value}`);
      return;
    }
    this.queue.enqueue({
      description: `"${options.subject}" -> ${options.to.value}`,
      send: () =>
        this.deliver(options).then(
          () => Object.assign(mailStatus, { lastSentAt: new Date().toISOString(), lastError: null }),
          (err: Error) => {
            mailStatus.lastError = `${new Date().toISOString()} ${err?.message ?? err}`;
            throw err;
          }
        ),
    });
  }

  private async deliver(options: SendMailOptions): Promise<void> {
    // Import dinamico: `cloudflare:sockets` solo existe dentro de Workers.
    const { WorkerMailer } = await import("worker-mailer");
    const mailer = await WorkerMailer.connect({
      host: this.smtp.host,
      port: this.smtp.port,
      secure: this.smtp.port === 465,
      startTls: this.smtp.port !== 465,
      credentials: { username: this.smtp.user, password: this.smtp.pass },
      authType: ["plain", "login"],
    });
    try {
      await mailer.send({
        from: this.formatFrom(),
        to: options.to.value,
        subject: options.subject,
        html: options.html,
        text: options.text,
      });
    } finally {
      await mailer.close().catch(() => undefined);
    }
  }

  async sendWelcomeEmail(to: Email, name: string): Promise<void> {
    await this.sendRendered(to, welcomeMail(name));
  }

  async sendOtpEmail(to: Email, otpCode: string): Promise<void> {
    await this.sendRendered(to, otpMail(otpCode));
  }

  async sendPinChangedAlert(to: Email, name: string): Promise<void> {
    await this.sendRendered(to, pinChangedMail(name, new Date()));
  }

  private async sendRendered(to: Email, mail: RenderedMail): Promise<void> {
    await this.sendMail({ to, subject: mail.subject, html: mail.html, text: mail.text });
  }

  /** SMTP_FROM puede venir como "WordHive <x@y>" o solo "x@y". */
  private formatFrom(): { name: string; email: string } {
    const match = /^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/.exec(this.smtp.from);
    return match ? { name: match[1].trim() || "WordHive", email: match[2].trim() } : { name: "WordHive", email: this.smtp.from.trim() };
  }
}
