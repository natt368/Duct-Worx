/* Offline use, and installing DUCT WORX as an app. */
import { useEffect, useState, useSyncExternalStore } from 'react';

interface InstallPrompt extends Event { prompt(): Promise<unknown> }
let offered: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const offer = (e: InstallPrompt | null) => { offered = e; listeners.forEach((f) => f()); };

export function startOffline() {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer(e as InstallPrompt); });
  addEventListener('appinstalled', () => offer(null));
  /* only the published build has the helper; if it cannot start, the site still works online */
  if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {});
}

export function InstallNote() {
  const prompt = useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => offered);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let gone = false;
    /* resolves once the whole site has been copied into the browser */
    void navigator.serviceWorker?.ready.then(() => { if (!gone) setReady(true); });
    return () => { gone = true; };
  }, []);
  if (!ready && !prompt) return null;
  return (
    <p className="row">
      {prompt && <button onClick={() => { void prompt.prompt(); offer(null); }}>Install DUCT WORX</button>}
      {ready && <span className="mut">Ready to work without internet.</span>}
    </p>
  );
}
