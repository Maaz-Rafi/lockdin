export function currentIstHour(now = new Date()) {
  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hour12: false,
  }).format(now);
  return Number(formatted) % 24;
}

export function isQuietHoursIst({
  hourIst,
  quietStartIst = 22,
  quietEndIst = 7,
}) {
  const h = ((Number(hourIst) % 24) + 24) % 24;
  const start = ((Number(quietStartIst) % 24) + 24) % 24;
  const end = ((Number(quietEndIst) % 24) + 24) % 24;
  if (start === end) return false;
  if (start > end) {
    return h >= start || h < end;
  }
  return h >= start && h < end;
}

export function evaluateNudgeDeliveryEligibility({
  optedIn = false,
  inAppEnabled = true,
  liveExamActive = false,
  hourIst = currentIstHour(),
  quietStartIst = 22,
  quietEndIst = 7,
}) {
  if (!optedIn || !inAppEnabled) {
    return { allowed: false, reason: 'opt_out' };
  }
  if (liveExamActive) {
    return { allowed: false, reason: 'live_exam_window' };
  }
  if (isQuietHoursIst({ hourIst, quietStartIst, quietEndIst })) {
    return { allowed: false, reason: 'quiet_hours' };
  }
  return { allowed: true, reason: 'ok' };
}
