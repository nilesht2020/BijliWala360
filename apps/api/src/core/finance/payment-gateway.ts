import { Injectable, Logger } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppConfig } from '../config/app-config';
import { DomainError } from '../errors/domain-error';

export type PaymentDomain = 'REGISTRATION' | 'BUSINESS' | 'ADVERTISING';

export interface CreateOrderInput {
  amountPaise: number;
  receipt: string;
  notes: { domain: PaymentDomain; paymentId: string; [key: string]: string };
}

/** A payment as the gateway reports it (gateway reconciliation, FR-REC-01). */
export interface GatewayPayment {
  id: string;
  orderId: string;
  amountPaise: number;
  status: string;
  method?: string;
  createdAt: Date;
  notes?: Record<string, string>;
}

export interface RefundResult {
  refundId: string;
  status: 'processed' | 'pending';
}

/**
 * Razorpay integration surface (SRS §11.2). `live` talks to the Razorpay REST API; `fake` is a
 * self-contained development gateway (used when no Razorpay keys are configured; refused in
 * production) that signs checkout results and webhooks exactly like Razorpay does.
 */
export abstract class PaymentGateway {
  abstract readonly mode: 'live' | 'fake';
  abstract readonly keyId: string;
  abstract createOrder(input: CreateOrderInput): Promise<{ orderId: string }>;
  abstract refund(
    paymentId: string,
    amountPaise: number,
    notes: Record<string, string>,
  ): Promise<RefundResult>;
  /** One payment as the gateway sees it now; null when the gateway does not know it. */
  abstract fetchPayment(paymentId: string): Promise<GatewayPayment | null>;
  /** Every payment attempt the gateway holds for an order (to avoid charging twice). */
  abstract listOrderPayments(orderId: string): Promise<GatewayPayment[]>;
  /** Payments created in [from, to) (paginated by the implementation). */
  abstract listPayments(from: Date, to: Date): Promise<GatewayPayment[]>;
  protected abstract readonly keySecret: string;
  protected abstract readonly webhookSecret: string;

  /** Checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
    return safeEqualHex(hmacHex(this.keySecret, `${orderId}|${paymentId}`), signature);
  }

  /** Webhook signature: HMAC_SHA256(raw request body, webhook_secret). */
  verifyWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
    return !!signature && safeEqualHex(hmacHex(this.webhookSecret, rawBody), signature);
  }
}

export function hmacHex(secret: string, data: string | Buffer): string {
  return createHmac('sha256', secret).update(data).digest('hex');
}

function safeEqualHex(expected: string, given: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given ?? '');
  return a.length === b.length && timingSafeEqual(a, b);
}

export class RazorpayGateway extends PaymentGateway {
  readonly mode = 'live' as const;
  private readonly logger = new Logger('Razorpay');

  constructor(
    readonly keyId: string,
    protected readonly keySecret: string,
    protected readonly webhookSecret: string,
    private readonly baseUrl = 'https://api.razorpay.com/v1',
  ) {
    super();
  }

  private async request<T>(method: 'POST' | 'GET', path: string, body?: object): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } };
    if (!res.ok) {
      this.logger.error({ status: res.status, path, error: json.error }, 'Razorpay request failed');
      throw new DomainError(
        'INTERNAL_ERROR',
        'The payment provider could not process the request. Please try again.',
      );
    }
    return json;
  }

  async createOrder(input: CreateOrderInput): Promise<{ orderId: string }> {
    const order = await this.request<{ id: string }>('POST', '/orders', {
      amount: input.amountPaise,
      currency: 'INR',
      receipt: input.receipt,
      notes: input.notes,
    });
    return { orderId: order.id };
  }

  async refund(paymentId: string, amountPaise: number, notes: Record<string, string>): Promise<RefundResult> {
    const refund = await this.request<{ id: string; status: string }>(
      'POST',
      `/payments/${paymentId}/refund`,
      {
        amount: amountPaise,
        notes,
      },
    );
    return { refundId: refund.id, status: refund.status === 'processed' ? 'processed' : 'pending' };
  }

  async fetchPayment(paymentId: string): Promise<GatewayPayment | null> {
    if (!/^pay_[A-Za-z0-9]+$/.test(paymentId)) return null;
    const p = await this.request<{
      id: string;
      order_id: string;
      amount: number;
      status: string;
      method?: string;
      created_at: number;
      notes?: Record<string, string>;
    }>('GET', `/payments/${paymentId}`);
    return {
      id: p.id,
      orderId: p.order_id,
      amountPaise: p.amount,
      status: p.status,
      ...(p.method ? { method: p.method } : {}),
      createdAt: new Date(p.created_at * 1000),
      ...(p.notes ? { notes: p.notes } : {}),
    };
  }

  async listOrderPayments(orderId: string): Promise<GatewayPayment[]> {
    if (!/^order_[A-Za-z0-9]+$/.test(orderId)) return [];
    const page = await this.request<{
      items: Array<{
        id: string;
        order_id: string;
        amount: number;
        status: string;
        method?: string;
        created_at: number;
        notes?: Record<string, string>;
      }>;
    }>('GET', `/orders/${orderId}/payments`);
    return page.items.map((p) => ({
      id: p.id,
      orderId: p.order_id,
      amountPaise: p.amount,
      status: p.status,
      ...(p.method ? { method: p.method } : {}),
      createdAt: new Date(p.created_at * 1000),
      ...(p.notes ? { notes: p.notes } : {}),
    }));
  }

  async listPayments(from: Date, to: Date): Promise<GatewayPayment[]> {
    const out: GatewayPayment[] = [];
    const fromSec = Math.floor(from.getTime() / 1000);
    const toSec = Math.floor(to.getTime() / 1000);
    for (let skip = 0; skip < 10_000; skip += 100) {
      const page = await this.request<{
        items: Array<{
          id: string;
          order_id: string;
          amount: number;
          status: string;
          created_at: number;
          notes?: Record<string, string>;
        }>;
      }>('GET', `/payments?from=${fromSec}&to=${toSec}&count=100&skip=${skip}`);
      for (const p of page.items)
        out.push({
          id: p.id,
          orderId: p.order_id,
          amountPaise: p.amount,
          status: p.status,
          createdAt: new Date(p.created_at * 1000),
          ...(p.notes ? { notes: p.notes } : {}),
        });
      if (page.items.length < 100) break;
    }
    return out;
  }
}

export interface FakeOrder {
  orderId: string;
  amountPaise: number;
  notes: CreateOrderInput['notes'];
}

/** Development gateway: deterministic secrets, in-memory orders, immediate refunds. */
export class FakePaymentGateway extends PaymentGateway {
  readonly mode = 'fake' as const;
  readonly keyId = 'rzp_test_fake';
  protected readonly keySecret = 'fake-key-secret';
  protected readonly webhookSecret = 'fake-webhook-secret';
  readonly orders = new Map<string, FakeOrder>();
  /** Payments the fake gateway has reported (for reconciliation). Tests may add or alter entries. */
  readonly payments = new Map<string, GatewayPayment>();

  async fetchPayment(paymentId: string): Promise<GatewayPayment | null> {
    return this.payments.get(paymentId) ?? null;
  }

  async listOrderPayments(orderId: string): Promise<GatewayPayment[]> {
    return [...this.payments.values()].filter((p) => p.orderId === orderId);
  }

  async listPayments(from: Date, to: Date): Promise<GatewayPayment[]> {
    return [...this.payments.values()].filter((p) => p.createdAt >= from && p.createdAt < to);
  }

  async createOrder(input: CreateOrderInput): Promise<{ orderId: string }> {
    const orderId = `order_fake_${randomBytes(7).toString('hex')}`;
    this.orders.set(orderId, { orderId, amountPaise: input.amountPaise, notes: input.notes });
    return { orderId };
  }

  async refund(): Promise<RefundResult> {
    return { refundId: `rfnd_fake_${randomBytes(7).toString('hex')}`, status: 'processed' };
  }

  /** What Razorpay Checkout returns to the browser after a successful payment. */
  checkoutResult(orderId: string): {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  } {
    const paymentId = `pay_fake_${randomBytes(7).toString('hex')}`;
    return {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: hmacHex(this.keySecret, `${orderId}|${paymentId}`),
    };
  }

  /** A signed webhook exactly as Razorpay would deliver it. */
  webhook(
    event: 'payment.captured' | 'payment.failed',
    order: FakeOrder,
    paymentId: string,
  ): { body: Buffer; signature: string; eventId: string } {
    const body = Buffer.from(
      JSON.stringify({
        entity: 'event',
        event,
        created_at: Math.floor(Date.now() / 1000),
        payload: {
          payment: {
            entity: {
              id: paymentId,
              order_id: order.orderId,
              amount: order.amountPaise,
              currency: 'INR',
              status: event === 'payment.captured' ? 'captured' : 'failed',
              method: 'upi',
              notes: order.notes,
              ...(event === 'payment.failed' ? { error_description: 'Payment declined (simulated)' } : {}),
            },
          },
        },
      }),
    );
    this.payments.set(paymentId, {
      id: paymentId,
      orderId: order.orderId,
      amountPaise: order.amountPaise,
      status: event === 'payment.captured' ? 'captured' : 'failed',
      createdAt: new Date(),
      notes: order.notes,
    });
    return {
      body,
      signature: hmacHex(this.webhookSecret, body),
      eventId: `evt_fake_${randomBytes(7).toString('hex')}`,
    };
  }
}

@Injectable()
export class PaymentGatewayFactory {
  static create(config: AppConfig): PaymentGateway {
    const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } = config.env;
    if (RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET && RAZORPAY_WEBHOOK_SECRET) {
      return new RazorpayGateway(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET);
    }
    const missing = Object.entries({ RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET })
      .filter(([, v]) => !v)
      .map(([k]) => k);
    if (missing.length < 3) {
      new Logger('PaymentGateway').warn(
        `Razorpay is only partly configured (missing ${missing.join(', ')}): using the payment simulator, no real payments.`,
      );
    }
    return new FakePaymentGateway(); // production config validation forbids this path
  }
}
