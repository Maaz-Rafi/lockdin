
import { adminContext, body, failure, json, LearningError, rateLimit } from '@/lib/learning/server';
import { getPurchase, reconcilePurchase } from '@/lib/billing/server';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const planIds = ['monthly', 'six-month', 'yearly'];
const invalid = () => new LearningError(400, 'Check the fields and try again.');

function text(value: unknown, max: number, required = true) {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) throw invalid();
  return value.trim();
}

function integer(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw invalid();
  return value;
}

function timestamp(value: unknown) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
    !Number.isFinite(Date.parse(value))) throw invalid();
  return new Date(value).toISOString();
}

function window(input: Record<string, unknown>, optional = false) {
  if (optional && !input.starts_at && !input.expires_at && !input.enabled) return { starts_at: null, expires_at: null };
  const starts_at = timestamp(input.starts_at);
  const expires_at = timestamp(input.expires_at);
  if (expires_at <= starts_at) throw invalid();
  return { starts_at, expires_at };
}

function validate(action: string, input: Record<string, unknown>) {
  switch (action) {
    case 'plan-draft':
      return { name: text(input.name, 80), description: text(input.description ?? '', 240, false),
        amount: integer(input.amount, 100, 10_000_000), months: integer(input.months, 1, 36),
        position: integer(input.position, 1, 50), enabled: input.enabled === true, featured: input.featured === true };
    case 'campaign-save':
      return { ...window(input, true), title: text(input.title, 100),
        description: text(input.description ?? '', 300, false), enabled: input.enabled === true };
    case 'promotion-save': {
      const code = text(input.code ?? '', 32, false).toUpperCase();
      if (code && !/^[A-Z0-9-]{3,32}$/.test(code)) throw invalid();
      const plans = input.plans;
      const eligible = input.eligible;
      if (!Array.isArray(plans) || plans.length > planIds.length || plans.some(item => !planIds.includes(item)) ||
        (eligible != null && (!Array.isArray(eligible) || eligible.length > 400 || eligible.some(id => typeof id !== 'string' || !uuid.test(id)))) ||
        (input.cohort != null && eligible != null) || !['fixed', 'percent'].includes(String(input.mode))) throw invalid();
      return { ...window(input), code: code || null, plans: [...new Set(plans)], eligible: eligible ?? null,
        name: text(input.name, 80), headline: text(input.headline ?? '', 100, false),
        description: text(input.description ?? '', 300, false), mode: input.mode,
        value: integer(input.value, 1, input.mode === 'percent' ? 99 : 10_000_000),
        minimum: integer(input.minimum ?? 0, 0, 10_000_000), priority: integer(input.priority ?? 0, 0, 10_000),
        max_total: input.max_total != null ? integer(input.max_total, 1, 100_000) : null,
        max_student: input.max_student != null ? integer(input.max_student, 1, 100_000) : null,
        cohort: input.cohort != null ? integer(input.cohort, 1, 400) : null,
        first_purchase: input.first_purchase === true, stackable: input.stackable === true,
        banner: input.banner === true, enabled: input.enabled === true };
    }
    case 'grant-add':
      if (typeof input.student_id !== 'string' || !uuid.test(input.student_id)) throw invalid();
      return { ...window(input), student_id: input.student_id, reason: text(input.reason, 300) };
    case 'grant-revoke':
      return { reason: text(input.reason, 300) };
    case 'plan-publish':
    case 'campaign-end':
    case 'promotion-archive':
      return {};
    default: throw invalid();
  }
}

export async function GET(request: Request) {
  try {
    const { db } = await adminContext(request);
    const url = new URL(request.url);
    const page = Math.max(0, Math.min(1000, Number.parseInt(url.searchParams.get('page') || '0', 10) || 0));
    const results = await Promise.all([
      db.from('membership_plans').select('*').order('id'),
      db.from('membership_campaign').select('*').single(),
      db.from('membership_promotions').select('*').order('starts_at', { ascending: false }),
      db.from('membership_purchases').select('*').order('created_at', { ascending: false }).range(page * 50, page * 50 + 49),
      db.from('membership_grants').select('*').order('starts_at', { ascending: false }).range(page * 50, page * 50 + 49),
      db.from('membership_audit').select('*').order('id', { ascending: false }).range(page * 50, page * 50 + 49),
      db.from('profiles').select('id,full_name,nickname,status').order('created_at').limit(400),
      db.rpc('membership_report', {
        p_start: url.searchParams.get('from') ? timestamp(url.searchParams.get('from')) : null,
        p_end: url.searchParams.get('to') ? timestamp(url.searchParams.get('to')) : null,
      }),
    ]);
    for (const result of results) if (result.error) throw result.error;
    const [plans, campaign, promotions, purchases, grants, audit, students, report] = results.map(item => item.data);
    return json({ plans, campaign, promotions, purchases, grants, audit, students, report, asOf: Date.now() });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    const { db, actor } = await adminContext(request);
    const input = await body(request, 48_000);
    const action = String(input.action || '');
    const id = typeof input.id === 'string' ? input.id : null;
    if (action === 'campaign-save' || action === 'campaign-end') {
      throw new LearningError(409, 'Manage Free Launch Access from Admin Settings.');
    }
    if (action === 'reconcile') {
      await rateLimit(db, 'billing-reconcile:' + actor, 12, 60);
      if (!id || !uuid.test(id)) throw invalid();
      await reconcilePurchase(db, await getPurchase(db, id));
      return json({ ok: true });
    }
    if (action.startsWith('plan-') && (!id || !planIds.includes(id)) ||
      ['grant-revoke', 'promotion-archive'].includes(action) && (!id || !uuid.test(id)) ||
      action === 'promotion-save' && id && !uuid.test(id)) throw invalid();
    const data = validate(action, input);
    const result = await db.rpc('membership_admin', { p_actor: actor, p_action: action, p_id: id, p_data: data });
    if (result.error) throw new LearningError(400, 'The change could not be saved. Check dates, limits, and duplicate codes.');
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
