
import { body, failure, json, LearningError, mutationOrigin, rateLimit, studentContext } from '@/lib/learning/server';
import { attachOrder, billingGateway, checkoutEnabled, cleanPurchase, getPurchase, purchasesFor, reconcilePurchase } from '@/lib/billing/server';
import { createOrder, verifySignature } from '../../../../../supabase/functions/_shared/membership-payments';
import { sourceOnlyAI, syntheticAI } from '@/lib/billing/ai';
import type { Plan, Quote } from '@/lib/billing/types';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const quoteMessages: Record<string, string> = {
  approval: 'An approved account is required.',
  plan: 'This plan is unavailable.',
  coupon: 'This coupon is unavailable for this purchase.',
  pending: 'A checkout is already pending. Open My Subscription to resume or check it.',
  request: 'This checkout request is already assigned to a different plan.',
  changed: 'The price or membership terms changed. Review the updated quote before continuing.',
};

export async function GET() {
  try {
    const { db, profile, membership } = await studentContext();
    const [planResult, purchases, hub, rescue] = await Promise.all([
      db.from('membership_plans').select('id,published'), purchasesFor(db, profile.id),
      db.from('hub_settings').select('enabled').maybeSingle(),
      db.from('rescue_settings').select('enabled,override').maybeSingle(),
    ]);
    if (planResult.error) throw planResult.error;
    const plans = (planResult.data as { id: string; published: Plan | null }[])
      .filter((entry): entry is { id: string; published: Plan } => entry.published?.enabled === true)
      .sort((a, b) => a.published.position - b.published.position);
    const offers = await Promise.all(plans.map(async plan => {
      const result = await db.rpc('membership_checkout', { p_student: profile.id, p_plan: plan.id, p_code: null });
      if (result.error) throw result.error;
      return { id: plan.id, ...plan.published, quote: result.data as Quote };
    }));
    const benefitGroups = [
      {
        title: 'Lockie & AI Teaching',
        items: [
          'AI Tutor: every topic of every chapter taught on a whiteboard, with voice, doubts and quizzes',
          'Lockie Session step-by-step guided tutoring with syllabus-ordered concepts & adaptive follow-ups',
          'Site-wide floating Lockie assistant across every page',
          'AI Study Companion & Studio with 4-model Hybrid Gemini + OpenAI fallback',
          'Dynamic monthly AI study allowance scaled cleanly inside your profile settings',
        ],
      },
      {
        title: 'Notes & Document Tools',
        items: [
          'Full Premium Notes Vault with clean previews and brand-only downloads',
          'Explain This slide-by-slide & full-document PDF/PPT breakdowns (ELI5, Exam Answer, TAPMI Case Style)',
          'KaTeX math rendering, worked examples, and collapsible source citations',
        ],
      },
      {
        title: 'Arenas & Exam Revision',
        items: [
          ...(rescue.data?.enabled && rescue.data.override !== 'closed'
            ? ['Last-Night Rescue Kit during its opening window']
            : ['Last-Night Rescue Kit (when opened for exams)']),
          'Solo Quiz Arena with adaptive Medium/Hard balance and zero question repeats',
          'Live 1v1 duels & Host-code Group Quiz Rooms (2–50 players) with real-time leaderboard XP',
          'Mistake Notebook spaced repetition, Teach-it-to-Lockie & timed Sample Papers',
        ],
      },
      {
        title: 'Memory, Community & Extras',
        items: [
          'Memory Lab curated mnemonics & custom on-demand recall hooks',
          'Watch It Instead vetted YouTube topic walkthroughs scoped to your semester',
          ...(hub.data?.enabled ? ['Community Feed, Doubt Drop & Study Rooms'] : []),
          'All 60 LOCKD.IN profile avatar badges plus custom photo uploads & 90-day session history',
        ],
      },
    ];
    const benefits = benefitGroups.flatMap((group) => group.items);
    if (sourceOnlyAI()) benefits.push('AI Studio and Battle Arena with eligible course material');
    else if (syntheticAI() && (process.env.MEMBERSHIP_AI_STAGING_USERS || '').split(',').map(id => id.trim()).includes(profile.id))
      benefits.push('Synthetic staging tests for AI study tools and Battle Arena');
    const ready = !membership.trial && checkoutEnabled(profile.id);
    const isTestMode = ready && (process.env.RAZORPAY_KEY_ID ?? '').trim().startsWith('rzp_test_');
    return json({ membership, purchases, offers, benefits, benefitGroups,
      checkoutReady: ready, testCheckout: isTestMode, asOf: Date.now() });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    mutationOrigin(request);
    const { db, profile, membership } = await studentContext();
    const input = await body(request, 8192);
    if (membership.trial && ['quote', 'reserve', 'resume'].includes(String(input.action))) {
      throw new LearningError(409, 'Subscriptions are paused during Free Launch Access. No payment is required.');
    }
    const config = billingGateway();
    if (input.action === 'verify' || input.action === 'reconcile' || input.action === 'resume') {
      await rateLimit(db, 'billing-status:' + profile.id, 15, 60);
      if (typeof input.id !== 'string' || !uuid.test(input.id)) throw new LearningError(400, 'Invalid purchase.');
      const purchase = await getPurchase(db, input.id, profile.id);
      if (input.action === 'verify') {
        if (!config || typeof input.payment !== 'string' || !/^pay_[a-zA-Z0-9]{1,80}$/.test(input.payment) ||
          !purchase.provider_order || !(await verifySignature(config.secret, purchase.provider_order + '|' + input.payment, input.signature))) {
          throw new LearningError(400, 'The checkout response could not be verified.');
        }
        return json({ purchase: cleanPurchase(await reconcilePurchase(db, purchase, input.payment)) });
      }
      const current = await reconcilePurchase(db, purchase);
      if (input.action === 'resume' && config && checkoutEnabled(profile.id) && current.state === 'pending' &&
        current.provider_order && Date.parse(current.reserved_until) > Date.now()) {
        return json({ purchase: cleanPurchase(current), checkout: { order: current.provider_order, key: config.key } });
      }
      return json({ purchase: cleanPurchase(current) });
    }

    if (!['quote', 'reserve'].includes(String(input.action))) throw new LearningError(400, 'Invalid checkout action.');
    if (typeof input.plan !== 'string' || !/^[a-z0-9-]{1,32}$/.test(input.plan))
      throw new LearningError(400, 'Choose a plan.');
    const coupon = typeof input.coupon === 'string' ? input.coupon.trim().toUpperCase() : '';
    if (coupon && !/^[A-Z0-9-]{3,32}$/.test(coupon)) throw new LearningError(400, quoteMessages.coupon);
    const reserve = input.action === 'reserve';
    await rateLimit(db, (reserve ? 'billing-order:' : 'billing-coupon:') + profile.id, reserve ? 5 : 12, 60);
    if (reserve && (!config || !checkoutEnabled(profile.id))) throw new LearningError(503, 'Checkout is currently unavailable.');
    if (reserve && (typeof input.request !== 'string' || !uuid.test(input.request) || !input.quote || typeof input.quote !== 'object'))
      throw new LearningError(400, 'Review the quote before checking out.');

    const result = await db.rpc('membership_checkout', {
      p_student: profile.id, p_plan: input.plan, p_code: coupon || null,
      ...(reserve ? { p_request: input.request, p_expected: input.quote } : {}),
    });
    if (result.error) throw result.error;
    if (result.data.error) throw new LearningError(409, quoteMessages[result.data.error] || 'Checkout is unavailable.', String(result.data.error));
    if (!reserve || !config) return json({ quote: result.data as Quote });

    let purchase = result.data.purchase as Awaited<ReturnType<typeof getPurchase>>;
    if (result.data.fresh) {
      try {
        purchase = await attachOrder(db, purchase, await createOrder(config, purchase.amount, purchase.id));
      } catch {
        return json({ purchase: cleanPurchase(purchase), checkout: null }, 202);
      }
    }
    return json({
      purchase: cleanPurchase(purchase),
      checkout: purchase.state === 'pending' && purchase.provider_order && Date.parse(purchase.reserved_until) > Date.now()
        ? { order: purchase.provider_order, key: config.key } : null,
    });
  } catch (error) { return failure(error); }
}
