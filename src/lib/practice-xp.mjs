export const STARTING_PROFILE_XP = 850;

/** A separate key per attempt prevents simultaneous tabs from overwriting each other's rewards. */
export function createPracticeXpStore({ studentId, pointsPerCorrect, getStorage, subscribeExternalChange, startingBalance = STARTING_PROFILE_XP }) {
  const prefix = `lockdin:practice-xp:v1:${studentId}:`;
  const listeners = new Set();
  let lastTotal = startingBalance;
  let unsubscribeExternal;

  function readRecord(raw, attemptId) {
    try {
      const record = JSON.parse(raw);
      return record?.version === 1 && record.studentId === studentId && record.attemptId === attemptId
        && Number.isInteger(record.questionCount) && record.questionCount > 0 && record.questionCount <= 1000
        && Number.isInteger(record.correctAnswers) && record.correctAnswers >= 0 && record.correctAnswers <= record.questionCount
        && record.amount === record.correctAnswers * pointsPerCorrect
        && typeof record.completedAt === 'string' && Number.isFinite(Date.parse(record.completedAt))
        ? record : null;
    } catch { return null; }
  }

  function getSnapshot() {
    try {
      const storage = getStorage();
      let total = startingBalance;
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (!key?.startsWith(prefix)) continue;
        const record = readRecord(storage.getItem(key), key.slice(prefix.length));
        if (record && Number.isSafeInteger(total + record.amount)) total += record.amount;
      }
      lastTotal = total;
    } catch { /* Reading blocked storage must not crash rendering or discard the last known balance. */ }
    return lastTotal;
  }

  const notify = () => listeners.forEach(listener => listener());

  function recordCompletion({ attemptId, correctAnswers, questionCount }) {
    const amount = correctAnswers * pointsPerCorrect;
    if (typeof attemptId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(attemptId)
      || !Number.isInteger(questionCount) || questionCount < 1 || questionCount > 1000
      || !Number.isInteger(correctAnswers) || correctAnswers < 0 || correctAnswers > questionCount) {
      return { saved: false, amount: 0 };
    }
    try {
      const storage = getStorage();
      const key = prefix + attemptId;
      const existing = readRecord(storage.getItem(key), attemptId);
      if (existing) return { saved: true, amount: existing.amount };
      const record = { version: 1, studentId, attemptId, correctAnswers, questionCount, amount, completedAt: new Date().toISOString() };
      storage.setItem(key, JSON.stringify(record));
      // Do not report a successful award if storage silently discarded the write.
      if (!readRecord(storage.getItem(key), attemptId)) return { saved: false, amount };
      notify();
      return { saved: true, amount };
    } catch { return { saved: false, amount }; }
  }

  function subscribe(listener) {
    listeners.add(listener);
    if (listeners.size === 1 && subscribeExternalChange) {
      unsubscribeExternal = subscribeExternalChange(key => {
        if (key === null || key.startsWith(prefix)) notify();
      });
    }
    return () => {
      listeners.delete(listener);
      if (!listeners.size) { unsubscribeExternal?.(); unsubscribeExternal = undefined; }
    };
  }

  return { getSnapshot, recordCompletion, subscribe, getServerSnapshot: () => startingBalance };
}
