'use client';

import { useEffect } from 'react';
import { onTabMessage } from '@/platform/broadcast';
import { loadLast, readRemember, rememberLast } from '@/platform/storage';
import { releaseForOtherTab } from '../import/importer';
import { dispatch, store } from './session';

/**
 * Restores the saved season after a reload, handles "Clear my data" from other tabs, and keeps
 * the selected year current in browser storage.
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
          if (cancelled || store.getState().generation !== generation) return;
          const enabled = readRemember();
          dispatch({
            type: 'hydrated',
            remember: enabled,
            year: last?.year ?? null,
            recap: enabled && last
              ? {
                  id: last.recap.recapKey,
                  source: 'remembered',
                  sourceFile: last.recap.sourceFile,
                  kind: last.recap.kind,
                  settings: last.recap.settings,
                  validation: last.validation,
                  years: last.recap.years,
                  stats: last.recap.stats,
                  genres: last.recap.genres ?? null,
                  cache: 'remembered',
                }
              : null,
          });
        })
        .catch(() => {
          if (!cancelled && store.getState().generation === generation) dispatch({ type: 'hydrated', remember: readRemember() });
        });
    }

    const off = onTabMessage((msg) => {
      if (msg.type === 'clear') releaseForOtherTab();
      if (msg.type === 'remember') dispatch({ type: 'remember/set', on: msg.on });
    });

    // Keep the "reopen after reload" pointer on the current recap and year.
    let lastPersonal = store.getState().personal;
    const unsub = store.subscribe(() => {
      const s = store.getState();
      const personal = s.personal;
      if (personal === lastPersonal) return;
      lastPersonal = personal;
      if (!s.remember || !personal || s.storageNote) return;
      void rememberLast(personal.recap.id, personal.recap.validation, personal.year, () => {
        const current = store.getState();
        return current.remember && current.personal === personal;
      });
    });

    return () => {
      cancelled = true;
      off();
      unsub();
    };
  }, []);

  return <>{children}</>;
}
