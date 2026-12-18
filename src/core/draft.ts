import { Dispatch, SetStateAction, useCallback, useEffect, useState } from 'react';

const PFX = 'ramfoods:draft:';
/**
 * useState that survives the page being reloaded, discarded by the browser or remounted (e.g. after switching browser tabs).
 * Pass key = null to turn it off (for example when editing a saved record). Call clear() when the form is closed or saved.
 */
export function useDraft<T>(key: string | null, initial: () => T): [T, Dispatch<SetStateAction<T>>, () => void] {
  const [v, setV] = useState<T>(() => {
    if (key) { try { const raw = sessionStorage.getItem(PFX + key); if (raw) return JSON.parse(raw) as T; } catch { /* ignore */ } }
    return initial();
  });
  useEffect(() => { if (key) { try { sessionStorage.setItem(PFX + key, JSON.stringify(v)); } catch { /* ignore */ } } }, [key, v]);
  const clear = useCallback(() => { if (key) { try { sessionStorage.removeItem(PFX + key); } catch { /* ignore */ } } }, [key]);
  return [v, setV, clear];
}
