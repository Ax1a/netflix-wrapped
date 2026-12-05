'use client';

import { useRef } from 'react';
import { soundtrack } from '@/platform/audio';
import { store } from '../recap/session';
import { startImport } from './importer';

/** Opens the native Files picker on phones and the file dialog on desktop. One CSV at a time. */
export function FilePickButton({ className, children, describedBy }: { className?: string; children: React.ReactNode; describedBy?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => {
          // Unlock audio inside the click, so a one-season story can open with its soundtrack.
          if (store.getState().player.sound) soundtrack.unlock();
          input.current?.click();
        }}
        aria-describedby={describedBy}
      >
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv,text/comma-separated-values"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) startImport(file, 'file');
        }}
      />
    </>
  );
}
