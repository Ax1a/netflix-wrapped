'use client';

import { useEffect } from 'react';
import { onTabMessage } from '@/platform/broadcast';
import { loadLast, readRemember, rememberLast } from '@/platform/storage';
import { releaseForOtherTab } from '../import/importer';
import { dispatch, store } from './session';

/**
 * Mounts once for the whole app: restores a remembered recap after a reload (only when the viewer
 * opted in), listens for "Clear my data" from other tabs, and keeps the remembered pointer current.
 */
export function SessionProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    let cancelled = false;
    const remember = readRemember();
    const generation = store.getState().generation;
    if (!remember) dispatch({ type: 'hydrated', remember: false });
    else {
      loadLast()
        .then((last) => {
          if (cancelled || store.getState().generation !== generation || store.getState().recap) {
            dispatch({ type: 'hydrated', remember });
            return;
          }
          dispatch({
            type: 'hydrated',
            remember,
            year: last?.year ?? null,
            recap: last
              ? {
                  id: last.recap.recapKey,
                  source: 'remembered',
                  fileName: null,
                  kind: last.recap.kind,
                  settings: last.recap.settings,
                  validation: last.validation,
                  years: last.recap.years,
                  stats: last.recap.stats,
                  cache: 'remembered',
                }
              : null,
          });
        })
        .catch(() => dispatch({ type: 'hydrated', remember }));
    }

    const off = onTabMessage((msg) => {
      if (msg.type === 'clear') releaseForOtherTab();
      if (msg.type === 'remember') dispatch({ type: 'remember/set', on: msg.on });
    });

    // Keep the "reopen after reload" pointer on the current recap and year.
    let lastKey = '';
    const unsub = store.subscribe(() => {
      const s = store.getState();
      if (!s.remember || !s.recap || s.recap.source === 'sample') return;
      const key = `${s.recap.id}|${s.year}`;
      if (key === lastKey) return;
      lastKey = key;
      void rememberLast(s.recap.id, s.recap.validation, s.year);
    });

    return () => {
      cancelled = true;
      off();
      unsub();
    };
  }, []);

  return <>{children}</>;
}
