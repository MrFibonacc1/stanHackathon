'use client';

import { useCallback, useEffect, useState } from 'react';
import { errText } from './meta';

export interface Loaded<T> { data: T | null; error: string | null; /** HTTP status of the failure, when the error carried one. */ errorStatus: number | null; loading: boolean; retry: () => void }

/**
 * Load something whenever `key` changes ('' = do nothing yet). Stale answers are dropped, so a slow
 * reply for an old key never lands on screen.
 */
export function useLoad<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null; status: number | null }>({ key: '', data: null, error: null, status: null });
  const [attempt, setAttempt] = useState(0);
  const full = key ? `${key}#${attempt}` : '';
  useEffect(() => {
    if (!full) return;
    let off = false;
    load()
      .then((data) => {
        if (!off) setState({ key: full, data, error: null, status: null });
      })
      .catch((e) => {
        if (!off) {
          const status = (e as { status?: unknown } | null)?.status;
          setState({ key: full, data: null, error: errText(e), status: typeof status === 'number' ? status : null });
        }
      });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `full` covers every input of `load`
  }, [full]);
  const fresh = full !== '' && state.key === full;
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { data: fresh ? state.data : null, error: fresh ? state.error : null, errorStatus: fresh ? state.status : null, loading: full !== '' && !fresh, retry };
}
