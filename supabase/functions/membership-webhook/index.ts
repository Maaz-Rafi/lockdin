
import { captureConfirmed, findOrder, orderPayments, readOrder, readPayment, readWebhook, settlement, testGateway } from '../_shared/membership-payments.ts';

type Pending = { id: string; amount: number; provider_order: string | null };

Deno.serve(async (request: Request) => {
  const reply = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
  if (request.method !== 'POST') return reply(405);
  const url = Deno.env.get('SUPABASE_URL');
  const role = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET');
  const config = testGateway(Deno.env.get('RAZORPAY_KEY_ID'), Deno.env.get('RAZORPAY_KEY_SECRET'));
  if (url !== 'https://hlhjukqalaprooxxqqje.supabase.co' || !role || !secret || !config) return reply(503);
  const supabase = async (path: string, body?: object) => {
    const result = await fetch(url + '/rest/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { apikey: role, Authorization: 'Bearer ' + role, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8000), redirect: 'error',
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!result.ok) throw new Error('Staging membership database request failed');
    return await result.json();
  };
  const bind = (order: { receipt: string; id: string; amount: number; currency: string }) =>
    supabase('rpc/membership_bind_order', {
      p_receipt: order.receipt, p_order: order.id, p_amount: order.amount, p_currency: order.currency,
    });

  try {
    if (new URL(request.url).pathname.endsWith('/reconcile')) {
      const expected = Deno.env.get('MEMBERSHIP_RECONCILE_TOKEN');
      const provided = request.headers.get('x-lockdin-reconcile');
      if (!expected || expected.length < 32 || provided !== expected) return reply(401);
      const due = await supabase('membership_purchases?select=id,amount,provider_order&state=in.(creating,pending)' +
        '&reserved_until=lte.' + encodeURIComponent(new Date().toISOString()) + '&order=reserved_until.asc&limit=8') as Pending[];
      const results = await Promise.allSettled(due.map(async purchase => {
        let orderId = purchase.provider_order;
        if (!orderId) {
          const order = await findOrder(config, purchase.id);
          if (order) {
            if (order.amount !== purchase.amount || !(await bind(order))) throw new Error('Staging order mismatch');
            orderId = order.id;
          }
        }
        const payments = orderId ? await orderPayments(config, orderId) : [];
        const captured = payments.find(payment => payment.order_id === orderId && captureConfirmed(payment));
        if (captured) {
          const state = await supabase('rpc/membership_record_payment', settlement(captured));
          if (state === 'unknown_order' || state === 'invalid_payment') throw new Error('Staging payment mismatch');
        } else if (!payments.some(payment => payment.status === 'authorized')) {
          await supabase('rpc/membership_expire', { p_purchase: purchase.id });
        }
      }));
      return reply(results.some(result => result.status === 'rejected') ? 503 : 204);
    }

    const event = await readWebhook(request, secret);
    if (!event) return reply(401);
    if (!event.paymentId) return reply(204);
    const payment = await readPayment(config, event.paymentId);
    if (!captureConfirmed(payment) || payment.id !== event.paymentId || !/^order_[a-zA-Z0-9]+$/.test(payment.order_id)) return reply(503);
    let state = await supabase('rpc/membership_record_payment', settlement(payment, event));
    if (state === 'unknown_order') {
      const order = await readOrder(config, payment.order_id);
      if (order.id !== payment.order_id || order.amount !== payment.amount || order.currency !== payment.currency ||
        !/^[0-9a-f-]{36}$/i.test(order.receipt) || !(await bind(order))) return reply(503);
      state = await supabase('rpc/membership_record_payment', settlement(payment, event));
    }
    if (state === 'unknown_order') return reply(503);
    return reply(state === 'invalid_payment' ? 422 : 204);
  } catch {
    return reply(503);
  }
});
