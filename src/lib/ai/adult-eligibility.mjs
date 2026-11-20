const profileFields = 'role,status,ai_age_verified_at';

export function isAdultAIEligible(profile) {
  if (!profile || profile.role !== 'student' || profile.status !== 'approved') return false;
  if (typeof profile.ai_age_verified_at !== 'string') return false;
  return Number.isFinite(Date.parse(profile.ai_age_verified_at));
}

export async function readAdultAIEligibility(db, studentId) {
  try {
    const { data, error } = await db.from('profiles')
      .select(profileFields)
      .eq('id', studentId)
      .maybeSingle();
    if (error) return { state: 'unavailable', eligible: false };
    return { state: 'available', eligible: isAdultAIEligible(data) };
  } catch {
    return { state: 'unavailable', eligible: false };
  }
}
