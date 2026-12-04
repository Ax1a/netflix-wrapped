/**
 * Tells other open tabs of this site to release their state when the viewer clears their data
 * (plan §7.6). Messages carry no personal data.
 */

export type TabMessage = { type: 'clear' } | { type: 'remember'; on: boolean };

const NAME = 'after-credits';
let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  channel ??= new BroadcastChannel(NAME);
  return channel;
}

export function broadcast(msg: TabMessage): void {
  try {
    getChannel()?.postMessage(msg);
  } catch {
    /* other tabs will still drop stale data on their next read */
  }
}

export function onTabMessage(handler: (msg: TabMessage) => void): () => void {
  const ch = getChannel();
  if (!ch) return () => {};
  const listener = (ev: MessageEvent<TabMessage>) => handler(ev.data);
  ch.addEventListener('message', listener);
  return () => ch.removeEventListener('message', listener);
}
