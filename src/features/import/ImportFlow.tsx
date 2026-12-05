'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatLongDate } from '@/domain/history/dates';
import { deviceTimeZone, listTimeZones } from '@/domain/history/timezone';
import { REASON_TEXT, type ExcludedReason, type InvalidReason, type SlashOrder, type ValidationSummary } from '@/domain/history/types';
import { fmt } from '@/domain/story/format';
import { dispatch, store, useSession } from '../recap/session';
import { FilePickButton } from './FilePickButton';
import { cancelImport, playSample, resolveImport } from './importer';
import styles from './import.module.css';

/**
 * The import dialog (plan §1 "Import"): progress, the questions a file needs, failures with a way
 * forward, and a review of skipped rows before showing results.
 */
export function ImportFlow({ navigateOnReady, samplePlaysHere = false }: { navigateOnReady: boolean; samplePlaysHere?: boolean }) {
  const imp = useSession((s) => s.import);
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);

  const open = imp.status === 'reading' || imp.status === 'needs-input' || imp.status === 'failed' || (imp.status === 'ready' && imp.review);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    const { import: currentImport, recap } = store.getState();
    if (imp.status !== 'ready' || imp.review || currentImport !== imp) return;
    // Consume the completed import before navigating so it cannot redirect a later visit home.
    dispatch({ type: 'import/dismiss' });
    const sample = recap?.source === 'sample';
    if (sample) {
      dispatch({ type: 'year/confirm' });
      dispatch({ type: 'player/open', index: 0 });
    }
    // The sample plays on top of the page it was started from, so closing it returns there.
    if (navigateOnReady && !(sample && samplePlaysHere)) router.push('/recap');
  }, [imp, navigateOnReady, samplePlaysHere, router]);

  const onCancel = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (imp.status === 'reading' || imp.status === 'needs-input') cancelImport();
    else if (imp.status === 'ready') continueReview();
    else dispatch({ type: 'import/dismiss' });
  };

  const continueReview = () => {
    dispatch({ type: 'import/reviewed' });
  };

  return (
    <dialog ref={dialog} className={styles.dialog} onCancel={onCancel} aria-labelledby="import-title">
      {imp.status === 'reading' && (
        <div className={styles.body} aria-live="polite">
          <div className={styles.punch} aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <h2 id="import-title" className={styles.title}>
            Reading your history
          </h2>
          <p className="muted">
            {imp.genres
              ? 'Matching your movies to their genres. Only movie titles are looked up.'
              : imp.source === 'sample'
                ? 'Loading the sample history with invented titles.'
                : `Reading ${imp.fileName} on this device.`}
            {!imp.genres && imp.rows > 0 ? ` ${fmt(imp.rows)} rows so far.` : ''}
          </p>
          <div className={styles.actions}>
            <button type="button" className="btn btn-ghost" onClick={cancelImport}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {imp.status === 'needs-input' && <Questions key={imp.requestId} />}

      {imp.status === 'failed' && (
        <div className={styles.body}>
          <p className="eyebrow">We couldn’t use this file</p>
          <h2 id="import-title" className={styles.title}>
            {imp.error.message}
          </h2>
          {imp.error.detail && <p className="muted">{imp.error.detail}</p>}
          <p className="muted">
            Need the right file? <Link href="/help">See how to download your viewing history</Link>.
          </p>
          <div className={styles.actions}>
            <FilePickButton className="btn btn-primary">Choose another file</FilePickButton>
            <button type="button" className="btn btn-ghost" onClick={() => void playSample()}>
              Play a sample
            </button>
            <button type="button" className="link-button" onClick={() => dispatch({ type: 'import/dismiss' })}>
              Close
            </button>
          </div>
        </div>
      )}

      {imp.status === 'ready' && imp.review && <Review onContinue={continueReview} />}
    </dialog>
  );
}

function Questions() {
  const imp = useSession((s) => s.import);
  const ids = useId();
  const zones = useMemo(() => listTimeZones(), []);
  const ins = imp.status === 'needs-input' ? imp.inspection : null;
  const [dateOrder, setDateOrder] = useState<SlashOrder | null>(null);
  const [profile, setProfile] = useState<string | null>(ins?.profiles.length === 1 ? ins.profiles[0]!.name : null);
  const [timeZone, setTimeZone] = useState(() => deviceTimeZone());
  if (imp.status !== 'needs-input' || !ins) return null;

  const ready = (!ins.needs.dateOrder || dateOrder) && (!ins.needs.profile || profile);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    void resolveImport({ dateOrder: dateOrder ?? undefined, profile: profile ?? undefined, timeZone });
  };

  return (
    <form className={styles.body} onSubmit={submit}>
      <p className="eyebrow">{ins.kind === 'quick' ? 'Profile viewing history' : 'Detailed viewing activity · beta'}</p>
      <h2 id="import-title" className={styles.title}>
        A quick check before your recap
      </h2>
      <p className="muted">
        {imp.fileName} · {fmt(ins.dataRows)} rows
      </p>

      {imp.error && (
        <div className="notice error" role="alert">
          <strong>{imp.error.message}</strong> {imp.error.detail}
        </div>
      )}

      {ins.needs.dateOrder && ins.dateQuestion && (
        <fieldset className={styles.fieldset}>
          <legend>
            Is <span className={styles.raw}>{ins.dateQuestion.example}</span> {formatLongDate(ins.dateQuestion.asMdy)} or{' '}
            {formatLongDate(ins.dateQuestion.asDmy)}?
          </legend>
          <p className={styles.hint}>Every date in this file could be read either way, so we ask once. Two-digit years 00–69 mean 2000–2069; 70–99 mean 1970–1999.</p>
          <label className={styles.option}>
            <input type="radio" name={`${ids}-order`} checked={dateOrder === 'mdy'} onChange={() => setDateOrder('mdy')} />
            <span>
              <strong>{formatLongDate(ins.dateQuestion.asMdy)}</strong>
              <small>Month first</small>
            </span>
          </label>
          <label className={styles.option}>
            <input type="radio" name={`${ids}-order`} checked={dateOrder === 'dmy'} onChange={() => setDateOrder('dmy')} />
            <span>
              <strong>{formatLongDate(ins.dateQuestion.asDmy)}</strong>
              <small>Day first</small>
            </span>
          </label>
        </fieldset>
      )}

      {ins.needs.profile && (
        <fieldset className={styles.fieldset}>
          <legend>Which profile is this recap for?</legend>
          <p className={styles.hint}>Only this profile’s rows are used. Profile names stay on this device and are never printed on a poster.</p>
          <div className={styles.options}>
            {ins.profiles.map((p) => (
              <label key={p.name} className={styles.option}>
                <input type="radio" name={`${ids}-profile`} checked={profile === p.name} onChange={() => setProfile(p.name)} />
                <span>
                  <strong>{p.name}</strong>
                  <small>{fmt(p.rows)} rows</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {ins.needs.timeZone && (
        <div className={styles.fieldset}>
          <label htmlFor={`${ids}-tz`} className={styles.legend}>
            Your time zone
          </label>
          <p className={styles.hint}>Start times in this file are UTC. Each session goes on the local date it started, with its full recorded duration.</p>
          <select id={`${ids}-tz`} className={styles.select} value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className={styles.actions}>
        <button type="submit" className="btn btn-primary" disabled={!ready || imp.busy}>
          {imp.busy ? 'Counting…' : 'Show my recap'}
        </button>
        <FilePickButton className="btn btn-ghost">Choose another file</FilePickButton>
        <button type="button" className="link-button" onClick={cancelImport}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function ValidationList({ v }: { v: ValidationSummary }) {
  const rows = [
    ...(Object.entries(v.excluded) as [ExcludedReason, number][]),
    ...(Object.entries(v.invalid) as [InvalidReason, number][]),
  ].filter(([, n]) => n > 0);
  return (
    <ul className={styles.reasons}>
      <li>
        <strong>{fmt(v.accepted)}</strong> of {fmt(v.dataRows)} rows can be used.
      </li>
      {rows.map(([k, n]) => (
        <li key={k}>
          <strong>{fmt(n)}</strong> {REASON_TEXT[k]}.
        </li>
      ))}
    </ul>
  );
}

function Review({ onContinue }: { onContinue: () => void }) {
  const recap = useSession((s) => s.recap);
  if (!recap?.validation) return null;
  return (
    <div className={styles.body}>
      <p className="eyebrow">Ready</p>
      <h2 id="import-title" className={styles.title}>
        Some rows were skipped
      </h2>
      <ValidationList v={recap.validation} />
      <p className="muted">Your recap uses only the rows that could be read. Nothing was sent anywhere.</p>
      <div className={styles.actions}>
        <button type="button" className="btn btn-primary" onClick={onContinue} autoFocus>
          Continue with {fmt(recap.validation.accepted)} rows
        </button>
        <FilePickButton className="btn btn-ghost">Choose another file</FilePickButton>
      </div>
    </div>
  );
}
