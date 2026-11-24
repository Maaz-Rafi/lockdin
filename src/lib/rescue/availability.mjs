export function rescuePortalStatus(settings, subjects = [], now = Date.now()) {
  if (!settings?.enabled) return 'Disabled';
  if (settings.override === 'closed') return 'Closed';
  if (settings.override === 'open') return 'Legacy open override · action required';
  if (settings.override !== 'schedule') return 'Needs dated schedule';

  const opensAt = Date.parse(settings.opens_at ?? '');
  const closesAt = Date.parse(settings.closes_at ?? '');
  if (!Number.isFinite(opensAt) || !Number.isFinite(closesAt) || closesAt <= opensAt)
    return 'Needs dated schedule';
  if (now < opensAt) return 'Scheduled';
  if (now >= closesAt) return 'Closed';

  const hasAvailableContent = subjects.some(subject => {
    if (!subject?.enabled || !subject.published) return false;
    const subjectOpens = subject.opens_at ? Date.parse(subject.opens_at) : opensAt;
    const subjectCloses = subject.closes_at ? Date.parse(subject.closes_at) : closesAt;
    return Number.isFinite(subjectOpens) && Number.isFinite(subjectCloses) &&
      subjectCloses > subjectOpens && now >= subjectOpens && now < subjectCloses;
  });

  return hasAvailableContent ? 'Open' : 'No eligible published subject content';
}
