'use client';

import { useCallback, useEffect, useState } from 'react';
import { errText } from './meta';

export interface Loaded<T> { data: T | null; error: string | null; loading: boolean; retry: () => void }

/**
 * Load something whenever `key` changes ('' = do nothing yet). Stale answers are dropped, so a slow
 * reply for an old key never lands on screen.
 */
export function useLoad<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: '', data: null, error: null });
  const [attempt, setAttempt] = useState(0);
  const full = key ? `${key}#${attempt}` : '';
  useEffect(() => {
    if (!full) return;
    let off = false;
    load()
      .then((data) => {
        if (!off) setState({ key: full, data, error: null });
      })
      .catch((e) => {
        if (!off) setState({ key: full, data: null, error: errText(e) });
      });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `full` covers every input of `load`
  }, [full]);
  const fresh = full !== '' && state.key === full;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { data: fresh ? state.data : null, error: fresh ? state.error : null, loading: full !== '' && !fresh, retry };
}
