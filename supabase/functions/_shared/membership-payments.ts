
export type GatewayConfig = { key: string; secret: string };
export type Payment = {
  id: string; order_id: string; status: string; captured: boolean;
  amount: number; currency: string; amount_refunded?: number; fee?: number | null;
};
type Order = { id: string; amount: number; currency: string; receipt: string; status: string };

export class GatewayError extends Error {
  readonly status: number;
  constructor(status: number) {
    super('Razorpay request could not be verified.');
    this.status = status;
  }
}

const PRODUCTION_SUPABASE_URL = 'https://cbspfkhtjigovxjhfrst.supabase.co';
const LOCAL_SUPABASE_RE = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/;

export function isAllowedWebhookTarget(url?: string, env: Record<string, string | undefined> = {}): boolean {
  if (typeof url !== 'string' || !url.trim()) return false;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return false;
  }
  const normalized = parsed.origin;
  const isLocal = parsed.protocol === 'http:' && LOCAL_SUPABASE_RE.test(normalized);
  if (parsed.protocol !== 'https:' && !isLocal) return false;
  if (normalized === PRODUCTION_SUPABASE_URL && env.BILLING_PRODUCTION_APPROVED !== 'true') {
    return false;
  }
  const rawAllowlist = env.ALLOWED_SUPABASE_URLS ?? '';
  const allowlist = rawAllowlist.split(',').map(entry => entry.trim()).filter(Boolean);
  if (!allowlist.length) return false;
  return allowlist.includes(normalized);
}

export function razorpayGateway(key?: string, secret?: string, allowLive = false): GatewayConfig | null {
  const normalizedKey = typeof key === 'string' ? key.trim() : '';
  const normalizedSecret = typeof secret === 'string' ? secret.trim() : '';
  if (!normalizedSecret) return null;
  if (normalizedKey.startsWith('rzp_test_')) return { key: normalizedKey, secret: normalizedSecret };
  if (allowLive && normalizedKey.startsWith('rzp_live_')) return { key: normalizedKey, secret: normalizedSecret };
  return null;
}

export function testGateway(key?: string, secret?: string): GatewayConfig | null {
  return razorpayGateway(key, secret, false);
}

async function call<T>(config: GatewayConfig, path: string, payload?: object): Promise<T> {
  let result: Response;
  try {
    result = await fetch('https://api.razorpay.com/v1/' + path, {
      method: payload ? 'POST' : 'GET',
      headers: {
        Authorization: 'Basic ' + btoa(config.key + ':' + config.secret),
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(9000),
      redirect: 'error',
    });
  } catch {
    throw new GatewayError(503);
  }
  if (!result.ok) throw new GatewayError(result.status);
  return await result.json() as T;
}

export function createOrder(config: GatewayConfig, amount: number, receipt: string) {
  return call<Order>(config, 'orders', { amount, currency: 'INR', receipt, partial_payment: false });
}

export async function findOrder(config: GatewayConfig, receipt: string) {
  const result = await call<{ items: Order[] }>(config, 'orders?receipt=' + encodeURIComponent(receipt));
  const matches = result.items.filter(order => order.receipt === receipt);
  if (matches.length > 1) throw new GatewayError(409);
  return matches[0];
}

export function readOrder(config: GatewayConfig, id: string) {
  return call<Order>(config, 'orders/' + encodeURIComponent(id));
}

export function readPayment(config: GatewayConfig, id: string) {
  return call<Payment>(config, 'payments/' + encodeURIComponent(id));
}

export async function orderPayments(config: GatewayConfig, id: string) {
  return (await call<{ items: Payment[] }>(config, 'orders/' + encodeURIComponent(id) + '/payments')).items;
}

export function captureConfirmed(payment: Payment) {
  return payment.captured === true && ['captured', 'refunded'].includes(payment.status);
}

export function checkoutOutcome(order: Order, payments: Payment[]) {
  if (payments.some(payment => payment.order_id !== order.id)) throw new GatewayError(409);
  const captured = payments.filter(captureConfirmed);
  if (captured.length > 1) throw new GatewayError(409);
  const payment = captured[0];
  if (payment) {
    if (payment.amount !== order.amount || payment.currency !== order.currency) throw new GatewayError(409);
    return { kind: 'captured' as const, order, payment };
  }
  if (['created', 'attempted'].includes(order.status) && payments.every(payment => payment.status === 'failed')) {
    return { kind: 'unpaid' as const, order };
  }
  return { kind: 'awaiting_capture' as const, order };
}

export async function inspectCheckout(config: GatewayConfig, purchase: { id: string; amount: number; provider_order: string | null }) {
  const order = purchase.provider_order ? await readOrder(config, purchase.provider_order) : await findOrder(config, purchase.id);
  if (!order) return { kind: 'unpaid' as const, order: null };
  if (order.receipt !== purchase.id || order.amount !== purchase.amount || order.currency !== 'INR' ||
      !/^order_[a-zA-Z0-9]+$/.test(order.id) || (purchase.provider_order && purchase.provider_order !== order.id)) {
    throw new GatewayError(409);
  }
  return checkoutOutcome(order, await orderPayments(config, order.id));
}

export async function verifySignature(secret: string, message: string | Uint8Array, value: unknown) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) return false;
  const bytes = typeof message === 'string' ? new TextEncoder().encode(message) : Uint8Array.from(message);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const signature = Uint8Array.from(value.match(/../g)!, pair => Number.parseInt(pair, 16));
  return crypto.subtle.verify('HMAC', key, signature, bytes);
}

export function settlement(payment: Payment, event?: { id: string; kind: string; at?: number; dispute?: string }) {
  return {
    p_order: payment.order_id, p_payment: payment.id,
    p_amount: payment.amount, p_currency: payment.currency,
    p_captured_at: event?.kind === 'payment.captured' && event.at && Number.isSafeInteger(event.at)
      ? new Date(event.at * 1000).toISOString() : new Date().toISOString(),
    p_refunded: payment.amount_refunded ?? 0, p_fee: payment.fee ?? null,
    p_dispute: event?.dispute ?? null, p_event: event?.id ?? null,
    p_event_at: event?.at && Number.isSafeInteger(event.at) ? new Date(event.at * 1000).toISOString() : null, p_kind: event?.kind ?? 'verification',
  };
}

export async function readWebhook(request: Request, secret: string) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  let size = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 128 * 1024) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const raw = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    raw.set(chunk, offset);
    offset += chunk.length;
  }
  if (!(await verifySignature(secret, raw, request.headers.get('x-razorpay-signature')))) return null;
  const id = request.headers.get('x-razorpay-event-id');
  if (!id || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(raw));
    const kind = data.event;
    if (typeof kind !== 'string') return null;
    if (!['payment.captured','order.paid','refund.processed','payment.dispute.created',
      'payment.dispute.won','payment.dispute.lost','payment.dispute.closed'].includes(kind)) {
      return { kind, id, paymentId: null };
    }
    const dispute = data.payload?.dispute?.entity;
    const paymentId = dispute?.payment_id ?? data.payload?.refund?.entity?.payment_id ?? data.payload?.payment?.entity?.id;
    if (typeof paymentId !== 'string' || !/^pay_[a-zA-Z0-9]+$/.test(paymentId)) return null;
    const state = kind === 'payment.dispute.lost' || dispute?.status === 'lost' ? 'lost'
      : kind === 'payment.dispute.won' || dispute?.status === 'won' ? 'won'
        : kind.startsWith('payment.dispute.') ? 'open' : undefined;
    return { kind, id, paymentId, at: typeof data.created_at === 'number' ? data.created_at : undefined, dispute: state };
  } catch {
    return null;
  }
}
