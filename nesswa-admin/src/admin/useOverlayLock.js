import { useEffect } from 'react';

// While a pop-up or side panel is open the page behind it must not be reachable: it cannot be
// scrolled (wheel, touch, keys) and the Tab key cannot walk into it. The scrim already catches
// clicks. Call this in the component that renders the overlay (or pass `active` for one that is
// only sometimes open). Overlays are found by role="dialog"; with two open, the last one in the page wins.
let locks = 0;
let savedOverflow = '';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function useOverlayLock(active = true) {
  useEffect(() => {
    if (!active) return undefined;

    if (locks === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    locks += 1;
    const opener = document.activeElement;

    const onKey = (e) => {
      if (e.key !== 'Tab') return;
      const dialogs = document.querySelectorAll('[role="dialog"]');
      const box = dialogs[dialogs.length - 1];
      if (!box) return;
      const items = [...box.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      locks -= 1;
      if (locks === 0) document.body.style.overflow = savedOverflow;
      // Put the keyboard back where it was, on the button that opened this.
      if (opener && opener !== document.body && typeof opener.focus === 'function' && document.contains(opener)) opener.focus();
    };
  }, [active]);
}
