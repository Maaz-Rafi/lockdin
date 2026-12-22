export function computeAllowanceProgressPct(spentInr, spendCapInr) {
  const cap = Number(spendCapInr);
  const spent = Number(spentInr);
  if (!Number.isFinite(cap) || cap <= 0) return spent > 0 ? 100 : 0;
  if (!Number.isFinite(spent) || spent <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((spent / cap) * 100)));
}
