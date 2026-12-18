export const AI_BASELINE_INR = 45;
export const AI_DEFAULT_STUDENT_INR = 15;

export function scaleRequestTarget(baseTarget, effectiveInr, baselineInr = AI_BASELINE_INR) {
  const safeBase = Number.isFinite(Number(baseTarget)) ? Math.max(0, Number(baseTarget)) : 0;
  const safeInr = Number.isFinite(Number(effectiveInr)) ? Math.max(0, Number(effectiveInr)) : AI_DEFAULT_STUDENT_INR;
  const safeBaseline = baselineInr > 0 ? baselineInr : AI_BASELINE_INR;
  return Math.max(0, Math.round(safeBase * (safeInr / safeBaseline)));
}

export function computeAllowanceProgressPct(spentInr, spendCapInr) {
  const cap = Number(spendCapInr);
  const spent = Number(spentInr);
  if (!Number.isFinite(cap) || cap <= 0) return spent > 0 ? 100 : 0;
  if (!Number.isFinite(spent) || spent <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((spent / cap) * 100)));
}
