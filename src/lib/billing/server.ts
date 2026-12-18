
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { LearningError } from '@/lib/learning/server';
import { captureConfirmed, findOrder, orderPayments, razorpayGateway, readPayment, settlement } from '../../../supabase/functions/_shared/membership-payments';
import { getBillingDiagnostics, isBillingTargetAllowed, isCheckoutEnabled, isProductionBillingApproved } from './checkout-gate.mjs';
import type { Purchase } from './types';

const safePurchaseFields = 'id,snapshot,listed,amount,state,reserved_until,created_at,starts_at,expires_at,refunded_amount';
type StoredPurchase = Purchase & { provider_order: string | null; student_id: string };

export function billingGateway() {
  if (!isBillingTargetAllowed(process.env)) return null;
  return razorpayGateway(
    process.env.RAZORPAY_KEY_ID,
    process.env.RAZORPAY_KEY_SECRET,
    isProductionBillingApproved(process.env),
  );
}

export function checkoutEnabled(studentId?: string) {
  return isCheckoutEnabled(studentId, process.env) && !!billingGateway();
}

export function billingDiagnostics() {
  return getBillingDiagnostics(process.env);
}

export function cleanPurchase(row: StoredPurchase): Purchase {
  return Object.fromEntries(safePurchaseFields.split(',').map(key => [key, row[key as keyof Purchase]])) as Purchase;
}

export async function purchasesFor(db: SupabaseClient, student: string) {
  const { data, error } = await db.from('membership_purchases').select(safePurchaseFields)
    .eq('student_id', student).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return data as Purchase[];
}

export async function getPurchase(db: SupabaseClient, id: string, student?: string) {
  const query = db.from('membership_purchases').select(`${safePurchaseFields},provider_order,student_id`).eq('id', id);
  if (student) query.eq('student_id', student);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data) throw new LearningError(404, 'Purchase was not found.');
  return data as StoredPurchase;
}

export async function attachOrder(db: SupabaseClient, purchase: StoredPurchase, order: { id: string; amount: number; currency: string; receipt: string }) {
  if (order.amount !== purchase.amount || order.currency !== 'INR' || order.receipt !== purchase.id ||
    !/^order_[a-zA-Z0-9]+$/.test(order.id)) throw new LearningError(503, 'Payment order could not be matched. Check My Subscription shortly.');
  const { data, error } = await db.rpc('membership_bind_order', {
    p_receipt: purchase.id, p_order: order.id, p_amount: order.amount, p_currency: order.currency,
  });
  if (error || !data) throw new LearningError(409, 'Checkout is being reconciled. Check My Subscription shortly.');
  const current = await getPurchase(db, purchase.id, purchase.student_id);
  if (current.provider_order !== order.id) throw new LearningError(409, 'Checkout is being reconciled. Check My Subscription shortly.');
  return current;
}

export async function reconcilePurchase(db: SupabaseClient, purchase: StoredPurchase, paymentId?: string) {
  const config = billingGateway();
  if (!config) throw new LearningError(503, 'Razorpay is not configured.');
  const expired = Date.parse(purchase.reserved_until) <= Date.now();
  if (!purchase.provider_order && (expired || Date.now() - Date.parse(purchase.created_at) >= 30_000)) {
    const match = await findOrder(config, purchase.id);
    if (match) purchase = await attachOrder(db, purchase, match);
  }
  if (purchase.provider_order) {
    const payments = paymentId ? [await readPayment(config, paymentId)] : await orderPayments(config, purchase.provider_order);
    const captured = payments.find(item => item.order_id === purchase.provider_order && captureConfirmed(item));
    if (captured) {
      const { data, error } = await db.rpc('membership_record_payment', settlement(captured));
      if (error) throw error;
      if (['unknown_order', 'invalid_payment'].includes(data))
        throw new LearningError(409, 'The payment could not be matched. Contact payment support.');
      return getPurchase(db, purchase.id, purchase.student_id);
    }
    if (payments.some(item => item.status === 'authorized')) return purchase;
  }
  if (expired && ['creating','pending'].includes(purchase.state)) {
    const { error } = await db.rpc('membership_expire', { p_purchase: purchase.id });
    if (error) throw error;
    return getPurchase(db, purchase.id, purchase.student_id);
  }
  return purchase;
}
