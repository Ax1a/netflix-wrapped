'use client';

import { useState } from 'react';
import { broadcast } from '@/platform/broadcast';
import { memoryRecap, readRemember, setRemember } from '@/platform/storage';
import { dispatch, store, useSession } from '../recap/session';

export function SaveHistoryToggle({ className }: { className?: string }) {
  const hydrated = useSession((s) => s.hydrated);
  const remember = useSession((s) => s.remember);
  const [saving, setSaving] = useState(false);

  const toggle = async (on: boolean) => {
    setSaving(true);
    const { generation, personal } = store.getState();
    const stored = personal && memoryRecap(personal.recap.id);
    try {
      const current = stored && personal
        ? { recap: { ...stored, sourceFile: personal.recap.sourceFile }, validation: personal.recap.validation, year: personal.year }
        : undefined;
      const ok = await setRemember(on, current);
      if (generation !== store.getState().generation) return;
      const enabled = readRemember();
      dispatch({ type: 'remember/set', on: enabled, note: ok ? null : 'This browser could not update local saving. You can still watch your recap in this tab.' });
      broadcast({ type: 'remember', on: enabled });
    } finally {
      setSaving(false);
    }
  };

  return (
    <label className={className}>
      <input type="checkbox" checked={remember} disabled={!hydrated || saving} onChange={(e) => void toggle(e.target.checked)} />
      <strong>Save my CSV and recap in this browser</strong>
    </label>
  );
}
