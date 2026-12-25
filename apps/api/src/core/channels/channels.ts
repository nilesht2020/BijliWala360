import { Global, Injectable, Logger, Module, Optional } from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import { AnkSmsProvider, HttpSmsProvider, MetaWhatsAppProvider, SmtpEmailProvider } from './providers';

/**
 * Provider-agnostic channel adapters (SRS §11.3-11.4, ARCHITECTURE T-15). The environment picks
 * the implementation (Phase 9): SMS_PROVIDER=anksms or http (any DLT gateway), WHATSAPP_PROVIDER=meta
 * (WhatsApp Cloud API), EMAIL_PROVIDER=smtp. The console adapters are the default everywhere else.
 */
export interface SendResult {
  providerMessageId: string;
}

export interface SmsMessage {
  to: string;
  body: string;
  dltTemplateId?: string;
}

export interface WhatsAppMessage {
  to: string;
  templateName: string;
  language: string;
  params: string[];
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
}

export interface SmsProvider {
  /** The gateway rejects text without an approved DLT template: such notifications are skipped. */
  readonly needsDltTemplate?: boolean;
  send(message: SmsMessage): Promise<SendResult>;
}
export interface WhatsAppProvider {
  send(message: WhatsAppMessage): Promise<SendResult>;
}
export interface EmailProvider {
  send(message: EmailMessage): Promise<SendResult>;
}

export const SMS_PROVIDER = Symbol('SMS_PROVIDER');
export const WHATSAPP_PROVIDER = Symbol('WHATSAPP_PROVIDER');
export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

export const mask = (to: string) => (to.length > 4 ? `${'*'.repeat(to.length - 4)}${to.slice(-4)}` : to);

/** `ravi@example.in` -> `r***@example.in`: enough to tell recipients apart in a log. */
export const maskEmail = (to: string) => {
  const at = to.indexOf('@');
  return at > 0 ? `${to[0]}***${to.slice(at)}` : mask(to);
};

/**
 * Message bodies and template parameters can hold sign-in codes and personal data, so they are
 * logged only outside production (log redaction check, Phase 11).
 */
const logsBodies = (config?: AppConfig) => !(config?.isProduction ?? process.env.NODE_ENV === 'production');

/** Development adapters: log instead of sending. Message bodies are only logged outside production. */
@Injectable()
export class ConsoleSmsProvider implements SmsProvider {
  private readonly logger = new Logger('SMS');
  private seq = 0;
  readonly sent: SmsMessage[] = [];

  constructor(@Optional() private readonly config?: AppConfig) {}

  async send(message: SmsMessage): Promise<SendResult> {
    this.sent.push(message);
    this.logger.log(
      logsBodies(this.config)
        ? `to=${mask(message.to)} body="${message.body}"`
        : `to=${mask(message.to)} (${message.body.length} chars)`,
    );
    this.seq += 1;
    return { providerMessageId: `console-sms-${Date.now()}-${this.seq}` };
  }
}

@Injectable()
export class ConsoleWhatsAppProvider implements WhatsAppProvider {
  private readonly logger = new Logger('WhatsApp');
  private seq = 0;
  readonly sent: WhatsAppMessage[] = [];

  constructor(@Optional() private readonly config?: AppConfig) {}

  async send(message: WhatsAppMessage): Promise<SendResult> {
    this.sent.push(message);
    const params = logsBodies(this.config) ? ` params=${JSON.stringify(message.params)}` : '';
    this.logger.log(`to=${mask(message.to)} template=${message.templateName}${params}`);
    this.seq += 1;
    return { providerMessageId: `console-wa-${Date.now()}-${this.seq}` };
  }
}

@Injectable()
export class ConsoleEmailProvider implements EmailProvider {
  private readonly logger = new Logger('Email');
  private seq = 0;
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<SendResult> {
    this.sent.push(message);
    this.logger.log(`to=${maskEmail(message.to)} subject="${message.subject}"`);
    this.seq += 1;
    return { providerMessageId: `console-email-${Date.now()}-${this.seq}` };
  }
}

@Global()
@Module({
  providers: [
    ConsoleSmsProvider,
    ConsoleWhatsAppProvider,
    ConsoleEmailProvider,
    {
      provide: SMS_PROVIDER,
      inject: [AppConfig, ConsoleSmsProvider],
      useFactory: (config: AppConfig, fallback: ConsoleSmsProvider): SmsProvider => {
        const env = config.env;
        if (env.SMS_PROVIDER === 'anksms')
          return new AnkSmsProvider({
            url: env.ANK_SMS_BASE_URL,
            user: env.ANK_SMS_USER ?? '',
            password: env.ANK_SMS_PASSWORD ?? '',
            sender: env.ANK_SMS_SENDER_ID ?? '',
            ...(env.ANK_SMS_ENTITY_ID ? { entityId: env.ANK_SMS_ENTITY_ID } : {}),
            ...(env.ANK_SMS_ROUTE ? { route: env.ANK_SMS_ROUTE } : {}),
          });
        return env.SMS_PROVIDER === 'http' && env.SMS_HTTP_URL
          ? new HttpSmsProvider({
              urlTemplate: env.SMS_HTTP_URL,
              method: env.SMS_HTTP_METHOD,
              sender: env.SMS_SENDER_ID,
              ...(env.SMS_HTTP_ID_FIELD ? { idField: env.SMS_HTTP_ID_FIELD } : {}),
            })
          : fallback;
      },
    },
    {
      provide: WHATSAPP_PROVIDER,
      inject: [AppConfig, ConsoleWhatsAppProvider],
      useFactory: (config: AppConfig, fallback: ConsoleWhatsAppProvider): WhatsAppProvider => {
        const env = config.env;
        return env.WHATSAPP_PROVIDER === 'meta' && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN
          ? new MetaWhatsAppProvider({
              phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
              accessToken: env.WHATSAPP_ACCESS_TOKEN,
              apiVersion: env.WHATSAPP_API_VERSION,
            })
          : fallback;
      },
    },
    {
      provide: EMAIL_PROVIDER,
      inject: [AppConfig, ConsoleEmailProvider],
      useFactory: (config: AppConfig, fallback: ConsoleEmailProvider): EmailProvider => {
        const env = config.env;
        return env.EMAIL_PROVIDER === 'smtp' && env.SMTP_URL
          ? new SmtpEmailProvider(env.SMTP_URL, env.EMAIL_FROM)
          : fallback;
      },
    },
  ],
  exports: [
    SMS_PROVIDER,
    WHATSAPP_PROVIDER,
    EMAIL_PROVIDER,
    ConsoleSmsProvider,
    ConsoleWhatsAppProvider,
    ConsoleEmailProvider,
  ],
})
export class ChannelsModule {}
