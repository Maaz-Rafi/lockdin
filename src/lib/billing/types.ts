
export type Membership = {
  approved: boolean;
  premium: boolean;
  paidUntil: string | null;
  scheduledAt: string | null;
  expiredAt: string | null;
  grantUntil: string | null;
  trial: { title: string; description: string; startsAt: string; expiresAt: string } | null;
  pending: boolean;
};

export type Plan = {
  name: string;
  months: number;
  amount: number;
  description: string;
  enabled: boolean;
  featured: boolean;
  position: number;
};

export type Quote = {
  listed: number;
  amount: number;
  discounts: { name: string; amount: number; banner: boolean }[];
  revision: number;
  campaignEnd: string | null;
};

export type Purchase = {
  id: string;
  snapshot: Plan & { planId: string; revision: number; discounts: Quote['discounts'] };
  listed: number;
  amount: number;
  state: 'creating' | 'pending' | 'expired' | 'captured' | 'refund_review' | 'refunded' | 'disputed' | 'charged_back';
  reserved_until: string;
  created_at: string;
  starts_at: string | null;
  expires_at: string | null;
  refunded_amount: number;
};

export const formatPrice = (paise: number) => new Intl.NumberFormat('en-IN', {
  currency: 'INR', style: 'currency', maximumFractionDigits: 2, minimumFractionDigits: 0,
}).format(paise / 100);

export const formatDate = (value: string) => new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
}).format(new Date(value)) + ' IST';

/** Just the day: 26 January 2027. */
export const formatDay = (value: string, year = true) => new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'long', ...(year ? { year: 'numeric' as const } : {}), timeZone: 'Asia/Kolkata',
}).format(new Date(value));
