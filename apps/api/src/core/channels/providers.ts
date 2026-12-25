import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';
import type {
  EmailMessage,
  EmailProvider,
  SendResult,
  SmsMessage,
  SmsProvider,
  WhatsAppMessage,
  WhatsAppProvider,
} from './channels';

const TIMEOUT_MS = 10_000;

/** E.164 (+919812345678) → digits only (919812345678), the form most Indian gateways expect. */
export const digitsOnly = (e164: string): string => e164.replace(/\D/g, '');

function pick(obj: unknown, path: string): unknown {
  return path
    .split('.')
    .reduce<unknown>(
      (o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined),
      obj,
    );
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

/* ================================================================ SMS: generic HTTP (DLT) gateway */

export interface HttpSmsOptions {
  urlTemplate: string;
  method: 'GET' | 'POST';
  sender: string;
  idField?: string;
}

/** Fills {to}, {message}, {templateId} and {sender} in the gateway URL, each URL-encoded. */
export function buildSmsUrl(template: string, m: SmsMessage, sender: string): string {
  const values: Record<string, string> = {
    to: digitsOnly(m.to),
    message: m.body,
    templateId: m.dltTemplateId ?? '',
    sender,
  };
  return template.replace(/\{(to|message|templateId|sender)\}/g, (_, k: string) =>
    encodeURIComponent(values[k] ?? ''),
  );
}

export class HttpSmsProvider implements SmsProvider {
  constructor(
    private readonly opts: HttpSmsOptions,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: SmsMessage): Promise<SendResult> {
    const url = buildSmsUrl(this.opts.urlTemplate, message, this.opts.sender);
    const res = await this.fetchFn(url, {
      method: this.opts.method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await readBody(res);
    if (!res.ok) throw new Error(`SMS gateway returned ${res.status}`);
    const id = this.opts.idField ? pick(body, this.opts.idField) : undefined;
    return {
      providerMessageId:
        typeof id === 'string' || typeof id === 'number' ? `sms-${id}` : `sms-${randomUUID()}`,
    };
  }
}

/* ================================================================ SMS: ANK SMS */

export interface AnkSmsOptions {
  url: string;
  user: string;
  password: string;
  sender: string;
  entityId?: string;
  route?: string;
}

/**
 * ANK SMS (`/api/mt/SendSMS`). The login goes in the JSON body, never in the URL, so it cannot end up
 * in logs. The gateway answers HTTP 200 even when it refuses a message: only ErrorCode 000 is a send.
 */
export class AnkSmsProvider implements SmsProvider {
  readonly needsDltTemplate = true;

  constructor(
    private readonly opts: AnkSmsOptions,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: SmsMessage): Promise<SendResult> {
    const { url, user, password, sender, entityId, route } = this.opts;
    const res = await this.fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Account: {
          User: user,
          Password: password,
          SenderId: sender,
          Channel: 'Trans',
          DCS: '0',
          ...(route ? { Route: route } : {}),
          ...(entityId ? { EntityId: entityId } : {}),
        },
        Messages: [
          {
            Number: digitsOnly(message.to),
            Text: message.body,
            ...(message.dltTemplateId ? { DLTTemplateId: message.dltTemplateId } : {}),
          },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await readBody(res);
    if (!res.ok) throw new Error(`ANK SMS returned ${res.status}`);
    const code = pick(body, 'ErrorCode');
    if (typeof code !== 'string' || !/^0+$/.test(code)) {
      const reason = pick(body, 'ErrorMessage');
      throw new Error(
        `ANK SMS refused the message (code ${typeof code === 'string' ? code : 'unknown'})${typeof reason === 'string' ? `: ${reason}` : ''}`,
      );
    }
    const id = pick(body, 'MessageData.0.MessageId') ?? pick(body, 'JobId');
    return {
      providerMessageId:
        typeof id === 'string' || typeof id === 'number' ? `sms-${id}` : `sms-${randomUUID()}`,
    };
  }
}

/* ================================================================ WhatsApp: Meta Cloud API */

export interface MetaWhatsAppOptions {
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
}

export function metaTemplateBody(m: WhatsAppMessage): Record<string, unknown> {
  return {
    messaging_product: 'whatsapp',
    to: digitsOnly(m.to),
    type: 'template',
    template: {
      name: m.templateName,
      language: { code: m.language },
      ...(m.params.length
        ? { components: [{ type: 'body', parameters: m.params.map((text) => ({ type: 'text', text })) }] }
        : {}),
    },
  };
}

export class MetaWhatsAppProvider implements WhatsAppProvider {
  constructor(
    private readonly opts: MetaWhatsAppOptions,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(message: WhatsAppMessage): Promise<SendResult> {
    const res = await this.fetchFn(
      `https://graph.facebook.com/${this.opts.apiVersion}/${encodeURIComponent(this.opts.phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.opts.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(metaTemplateBody(message)),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    const body = await readBody(res);
    if (!res.ok) {
      const err = pick(body, 'error.message');
      throw new Error(`WhatsApp API ${res.status}${typeof err === 'string' ? `: ${err}` : ''}`);
    }
    const id = pick(body, 'messages.0.id');
    if (typeof id !== 'string') throw new Error('WhatsApp API returned no message id');
    return { providerMessageId: id };
  }
}

/* ================================================================ Email: SMTP */

const CRLF = '\r\n';

/** RFC 2047 encoded-word for non-ASCII header text; CR and LF are removed (header injection). */
export function encodeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ');
  return /^[\x20-\x7e]*$/.test(clean)
    ? clean
    : `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

export function buildMime(from: string, m: EmailMessage, now = new Date()): string {
  if (/[\r\n<>]/.test(m.to)) throw new Error('Invalid recipient');
  const domain = /@([^>\s]+)>?\s*$/.exec(from)?.[1] ?? 'localhost';
  const body = Buffer.from(m.html, 'utf8')
    .toString('base64')
    .replace(/.{1,76}/g, (l) => l + CRLF);
  return [
    `From: ${from.replace(/[\r\n]+/g, ' ')}`,
    `To: ${m.to}`,
    `Subject: ${encodeHeader(m.subject)}`,
    `Date: ${now.toUTCString()}`,
    `Message-ID: <${randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join(CRLF);
}

/** One SMTP conversation: reads multi-line replies (`250-...` / `250 ...`). */
class SmtpSession {
  private buffer = '';
  private waiters: Array<(line: string) => void> = [];
  private lines: string[] = [];
  private failure: Error | null = null;

  constructor(private socket: Socket | TLSSocket) {
    this.attach(socket);
  }

  private attach(socket: Socket | TLSSocket): void {
    socket.setEncoding('utf8');
    socket.setTimeout(TIMEOUT_MS, () => socket.destroy(new Error('SMTP timeout')));
    socket.on('data', (chunk: string) => {
      this.buffer += chunk;
      let i: number;
      while ((i = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, i).replace(/\r$/, '');
        this.buffer = this.buffer.slice(i + 1);
        const waiter = this.waiters.shift();
        if (waiter) waiter(line);
        else this.lines.push(line);
      }
    });
    socket.on('error', (err) => {
      this.failure = err;
      for (const w of this.waiters.splice(0)) w(`000 ${err.message}`);
    });
  }

  private nextLine(): Promise<string> {
    if (this.failure) return Promise.resolve(`000 ${this.failure.message}`);
    const line = this.lines.shift();
    if (line !== undefined) return Promise.resolve(line);
    return new Promise((resolve) => this.waiters.push(resolve));
  }

  async reply(): Promise<{ code: number; text: string }> {
    const parts: string[] = [];
    for (;;) {
      const line = await this.nextLine();
      parts.push(line.slice(4));
      if (line[3] !== '-') return { code: Number(line.slice(0, 3)), text: parts.join('\n') };
    }
  }

  async command(line: string, expect: number[]): Promise<string> {
    this.socket.write(line + CRLF);
    const r = await this.reply();
    if (!expect.includes(r.code)) throw new Error(`SMTP ${line.split(' ')[0]} failed: ${r.code} ${r.text}`);
    return r.text;
  }

  async upgrade(servername: string): Promise<void> {
    const plain = this.socket;
    plain.removeAllListeners('data');
    const secure = tlsConnect({ socket: plain, servername });
    await new Promise<void>((resolve, reject) => {
      secure.once('secureConnect', resolve);
      secure.once('error', reject);
    });
    this.socket = secure;
    this.buffer = '';
    this.attach(secure);
  }

  close(): void {
    this.socket.end();
  }
}

export class SmtpEmailProvider implements EmailProvider {
  private readonly logger = new Logger('SMTP');

  constructor(
    private readonly smtpUrl: string,
    private readonly from: string,
  ) {}

  async send(message: EmailMessage): Promise<SendResult> {
    const url = new URL(this.smtpUrl);
    const implicitTls = url.protocol === 'smtps:';
    const port = Number(url.port || (implicitTls ? 465 : 587));
    const host = url.hostname;
    const socket = await new Promise<Socket | TLSSocket>((resolve, reject) => {
      const s = implicitTls ? tlsConnect({ host, port, servername: host }) : netConnect({ host, port });
      s.once(implicitTls ? 'secureConnect' : 'connect', () => resolve(s));
      s.once('error', reject);
    });
    const smtp = new SmtpSession(socket);
    try {
      const greeting = await smtp.reply();
      if (greeting.code !== 220) throw new Error(`SMTP greeting ${greeting.code}`);
      let caps = await smtp.command('EHLO bijliwala', [250]);
      // `?tls=off` is for local mail catchers (e.g. smtp://localhost:1025?tls=off) only.
      if (!implicitTls && url.searchParams.get('tls') !== 'off') {
        if (!/STARTTLS/i.test(caps)) throw new Error('SMTP server does not offer STARTTLS');
        await smtp.command('STARTTLS', [220]);
        await smtp.upgrade(host);
        caps = await smtp.command('EHLO bijliwala', [250]);
      }
      if (url.username) {
        const user = decodeURIComponent(url.username);
        const pass = decodeURIComponent(url.password);
        const token = Buffer.from(`\u0000${user}\u0000${pass}`, 'utf8').toString('base64');
        if (/AUTH[^\n]*PLAIN/i.test(caps)) await smtp.command(`AUTH PLAIN ${token}`, [235]);
        else {
          await smtp.command('AUTH LOGIN', [334]);
          await smtp.command(Buffer.from(user).toString('base64'), [334]);
          await smtp.command(Buffer.from(pass).toString('base64'), [235]);
        }
      }
      const fromAddress = /<([^>]+)>/.exec(this.from)?.[1] ?? this.from;
      await smtp.command(`MAIL FROM:<${fromAddress}>`, [250]);
      await smtp.command(`RCPT TO:<${message.to}>`, [250, 251]);
      await smtp.command('DATA', [354]);
      // Base64 body lines never start with ".", so no dot-stuffing is needed.
      const queued = await smtp.command(`${buildMime(this.from, message)}${CRLF}.`, [250]);
      await smtp.command('QUIT', [221]).catch(() => undefined);
      const id = /(?:queued as|id=?)\s*([\w.-]+)/i.exec(queued)?.[1];
      return { providerMessageId: `smtp-${id ?? randomUUID()}` };
    } catch (err) {
      this.logger.warn(`SMTP send failed: ${(err as Error).message}`);
      throw err;
    } finally {
      smtp.close();
    }
  }
}
