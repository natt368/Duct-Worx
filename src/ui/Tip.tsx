import { useEffect, useState } from 'react';

/**
 * The name of a button, in a small box by the mouse, as in CAD programs.
 * Any element with a title shows it here instead of the browser's slow tooltip;
 * keyboard users get it beside the focused button.
 */
export function Tip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    let timer = 0, el: HTMLElement | null = null;
    const text = (e: HTMLElement) => {
      if (e.title) { e.dataset.tip = e.title; e.removeAttribute('title'); }
      return e.dataset.tip ?? '';
    };
    const place = (x: number, y: number) => ({ x: Math.min(x, innerWidth - 240), y: Math.min(y, innerHeight - 40) });
    const over = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const at = (e.target as Element).closest?.<HTMLElement>('[title], [data-tip]') ?? null;
      if (at === el) return;
      el = at;
      clearTimeout(timer);
      setTip(null);
      if (!at) return;
      const t = text(at), x = e.clientX, y = e.clientY;
      if (t) timer = window.setTimeout(() => setTip({ text: t, ...place(x + 14, y + 20) }), 300);
    };
    const move = (e: PointerEvent) => { if (el) setTip((v) => v && { ...v, ...place(e.clientX + 14, e.clientY + 20) }); };
    const focus = (e: FocusEvent) => {
      const at = (e.target as Element).closest?.<HTMLElement>('.tools button, .actions .act, [data-tip]');
      if (!at || !(at as HTMLElement).matches(':focus-visible')) return;
      const t = text(at), r = at.getBoundingClientRect();
      if (t) setTip({ text: t, ...(at.closest('.tools') ? place(r.right + 8, r.top + 8) : place(r.left, r.bottom + 6)) });
    };
    const hide = () => { clearTimeout(timer); el = null; setTip(null); };
    /* the pointer left the window: nothing else would clear the box */
    const out = (e: PointerEvent) => { if (!e.relatedTarget) hide(); };
    addEventListener('pointerover', over);
    addEventListener('pointermove', move);
    addEventListener('pointerout', out);
    addEventListener('blur', hide);
    addEventListener('focusin', focus);
    addEventListener('focusout', hide);
    addEventListener('pointerdown', hide);
    addEventListener('keydown', hide);
    addEventListener('scroll', hide, true);
    return () => {
      clearTimeout(timer);
      removeEventListener('pointerover', over); removeEventListener('pointermove', move); removeEventListener('pointerout', out); removeEventListener('blur', hide); removeEventListener('focusin', focus);
      removeEventListener('focusout', hide); removeEventListener('pointerdown', hide); removeEventListener('keydown', hide); removeEventListener('scroll', hide, true);
    };
  }, []);
  return tip ? <div className="tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div> : null;
}
