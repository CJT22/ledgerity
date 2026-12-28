import { useCallback, useState } from 'react';

/**
 * A true/false preference kept for the current browser session (sessionStorage): it survives
 * moving between pages and reloading, and resets once the tab or browser is closed, so the
 * next start of the app begins from `initial` again.
 */
export function useSessionFlag(key: string, initial = false): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState<boolean>(() => {
    try {
      const raw = window.sessionStorage.getItem(key);
      return raw === null ? initial : raw === 'true';
    } catch {
      return initial;
    }
  });

  const update = useCallback(
    (next: boolean) => {
      setValue(next);
      try {
        window.sessionStorage.setItem(key, String(next));
      } catch {
        // storage blocked: the choice still holds while this page stays open
      }
    },
    [key],
  );

  return [value, update];
}
