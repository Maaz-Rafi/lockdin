'use client';
import { useSyncExternalStore } from 'react';
import { useStudent } from '@/components/auth/StudentProvider';
import { XP_PER_QUIZ_CORRECT } from '@/lib/constants';
import { createPracticeXpStore } from '@/lib/practice-xp.mjs';

const stores = new Map<string, ReturnType<typeof createPracticeXpStore>>();
export function usePracticeXpStore() {
  const { profile } = useStudent();
  let store = stores.get(profile.id);
  if (!store) {
    store = createPracticeXpStore({
      studentId: profile.id, pointsPerCorrect: XP_PER_QUIZ_CORRECT, startingBalance: 0,
      getStorage: () => window.localStorage,
      subscribeExternalChange: (listener: (key: string | null) => void) => {
        const onStorage = (event: StorageEvent) => {
          try { if (event.storageArea === window.localStorage) listener(event.key); } catch { /* Retain last known balance. */ }
        };
        window.addEventListener('storage', onStorage);
        return () => window.removeEventListener('storage', onStorage);
      },
    });
    stores.set(profile.id, store);
  }
  return store;
}
export function usePracticeXp() {
  const store = usePracticeXpStore();
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
}
