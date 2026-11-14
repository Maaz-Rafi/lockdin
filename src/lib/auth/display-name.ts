export function studentDisplayName(profile: { full_name?: string | null; nickname?: string | null; email?: string | null }) {
  const emailPrefix = profile.email?.split('@')[0]?.toLowerCase();
  const name = [profile.full_name, profile.nickname].map(value => value?.trim()).find(value =>
    value && !value.includes('@') && value.toLowerCase() !== emailPrefix &&
    !['student', 'verified student', 'approved student', 'member'].includes(value.toLowerCase()));
  return name?.slice(0, 100) || 'Member';
}
