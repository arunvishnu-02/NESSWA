import { useEffect, useRef } from 'react';
import { reloadAll } from '../services/db';
import styles from './admin.module.css';

// Touch gestures for the phone layout. Everything here listens passively, so it can never hold up
// scrolling, and nothing is drawn through React while a finger is moving.
//
//   Pull down from the top of the page   -> refresh the dashboard's data
//   Swipe in from the LEFT edge           -> back to the previous page
//   Swipe in from the RIGHT edge          -> forward to the next page
//
// On a computer the browser's own two-finger swipe does the same (it is left switched on); and a
// mouse can do it too by pressing at the left or right edge of the window and dragging inward.
const EDGE = 24;        // px from the screen edge where an edge swipe may start
const PULL_AT = 64;     // px the page must be pulled before letting go refreshes it
const SWIPE_AT = 80;    // px an edge swipe must travel to count

export default function MobileGestures() {
  const pull = useRef(null);
  const edge = useRef(null);

  useEffect(() => {
    let g = null;                         // the gesture in progress: { kind, x, y, locked }
    let busy = false;
    const pullEl = pull.current;
    const edgeEl = edge.current;

    const blocked = (target) => (
      document.querySelector('[aria-modal="true"]')                           // a panel, pop-up or calendar is open
      || target.closest?.('[class*="bars"], [class*="tableWrap"], [class*="statusTabs"], input, textarea, select')
    );

    const showPull = (d) => {
      pullEl.style.transform = `translate(-50%, ${d - 52}px)`;
      pullEl.style.opacity = String(Math.min(1, d / 40));
      pullEl.dataset.ready = d >= PULL_AT ? 'yes' : 'no';
      pullEl.firstChild.style.transform = `rotate(${Math.min(d / PULL_AT, 1) * 180}deg)`;
    };
    const hidePull = () => { pullEl.style.transform = 'translate(-50%, -60px)'; pullEl.style.opacity = '0'; pullEl.dataset.busy = 'no'; };
    const showEdge = (side, amount, y) => {
      edgeEl.dataset.side = side;
      edgeEl.style.top = `${y - 22}px`;
      edgeEl.style.opacity = String(Math.min(1, amount / SWIPE_AT));
      const slide = Math.min(amount, SWIPE_AT) * 0.55;
      edgeEl.style.transform = `translateX(${side === 'left' ? slide - 50 : 50 - slide}px) scale(${amount >= SWIPE_AT ? 1.12 : 1})`;
    };
    const hideEdge = () => { edgeEl.style.opacity = '0'; };

    const onStart = (e) => {
      if (busy || e.touches.length !== 1 || blocked(e.target)) { g = null; return; }
      const t = e.touches[0];
      let kind = null;
      if (t.clientX <= EDGE) kind = 'left';
      else if (t.clientX >= window.innerWidth - EDGE) kind = 'right';
      else if (window.scrollY <= 0) kind = 'pull';
      g = kind ? { kind, x: t.clientX, y: t.clientY, dx: 0, dy: 0, on: false } : null;
    };

    const onMove = (e) => {
      if (!g) return;
      const t = e.touches[0];
      g.dx = t.clientX - g.x;
      g.dy = t.clientY - g.y;
      if (g.kind === 'pull') {
        if (g.dy < 0 || Math.abs(g.dx) > g.dy) { if (g.on) hidePull(); g.on = false; if (g.dy < -8) g = null; return; }
        if (window.scrollY > 0) { g = null; hidePull(); return; }
        g.on = true;
        showPull(Math.min(110, g.dy * 0.5));                  // it gets heavier the further it is pulled
      } else {
        const inward = g.kind === 'left' ? g.dx : -g.dx;
        if (inward <= 0 || Math.abs(g.dy) > Math.abs(g.dx)) { hideEdge(); return; }
        g.on = true;
        showEdge(g.kind, inward, g.y);
      }
    };

    const onEnd = async () => {
      if (!g) return;
      const { kind, dx, dy, on } = g;
      g = null;
      if (kind === 'pull') {
        if (on && Math.min(110, dy * 0.5) >= PULL_AT) {
          busy = true;
          pullEl.dataset.busy = 'yes';
          pullEl.style.transform = 'translate(-50%, 76px)';
          await Promise.all([reloadAll().catch(() => {}), new Promise((r) => setTimeout(r, 700))]);
          hidePull();
          busy = false;
        } else hidePull();
        return;
      }
      hideEdge();
      const inward = kind === 'left' ? dx : -dx;
      if (on && inward >= SWIPE_AT && Math.abs(dy) < 60) {
        if (kind === 'left') { if (window.history.length > 1) window.history.back(); } else window.history.forward();
      }
    };

    const onCancel = () => { g = null; hidePull(); hideEdge(); };

    // The mouse version of the edge swipe (a computer). Same rules, same distances.
    let m = null;
    const onMouseDown = (e) => {
      if (e.button !== 0 || busy || blocked(e.target)) return;
      const kind = e.clientX <= EDGE ? 'left' : e.clientX >= window.innerWidth - EDGE ? 'right' : null;
      m = kind ? { kind, x: e.clientX, y: e.clientY, dx: 0, dy: 0, on: false } : null;
    };
    const onMouseMove = (e) => {
      if (!m) return;
      m.dx = e.clientX - m.x; m.dy = e.clientY - m.y;
      const inward = m.kind === 'left' ? m.dx : -m.dx;
      if (inward <= 8 || Math.abs(m.dy) > Math.abs(m.dx)) { hideEdge(); return; }
      if (!m.on) { m.on = true; document.body.style.userSelect = 'none'; }      // no text gets selected while dragging
      showEdge(m.kind, inward, m.y);
    };
    const onMouseUp = () => {
      if (!m) return;
      const { kind, dx, dy, on } = m;
      m = null;
      document.body.style.userSelect = '';
      hideEdge();
      const inward = kind === 'left' ? dx : -dx;
      if (on && inward >= SWIPE_AT && Math.abs(dy) < 60) {
        if (kind === 'left') { if (window.history.length > 1) window.history.back(); } else window.history.forward();
      }
    };

    const opts = { passive: true };
    document.addEventListener('touchstart', onStart, opts);
    document.addEventListener('touchmove', onMove, opts);
    document.addEventListener('touchend', onEnd, opts);
    document.addEventListener('touchcancel', onCancel, opts);
    document.addEventListener('mousedown', onMouseDown, opts);
    document.addEventListener('mousemove', onMouseMove, opts);
    document.addEventListener('mouseup', onMouseUp, opts);
    return () => {
      document.removeEventListener('touchstart', onStart, opts);
      document.removeEventListener('touchmove', onMove, opts);
      document.removeEventListener('touchend', onEnd, opts);
      document.removeEventListener('touchcancel', onCancel, opts);
      document.removeEventListener('mousedown', onMouseDown, opts);
      document.removeEventListener('mousemove', onMouseMove, opts);
      document.removeEventListener('mouseup', onMouseUp, opts);
    };
  }, []);

  return (
    <>
      <div ref={pull} className={styles.ptr} data-busy="no" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
        <i />
      </div>
      <div ref={edge} className={styles.edgeHint} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
      </div>
    </>
  );
}
