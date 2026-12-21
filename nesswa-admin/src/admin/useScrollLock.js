import { useEffect } from 'react';
import useOverlayLock from './useOverlayLock';

// For dropdowns, menus and pickers: while one is open nothing behind it scrolls — not the page,
// and not a side panel or pop-up it sits in. The page is locked like any other overlay, and mouse
// wheel and touch drags are ignored everywhere except inside `allowRef` (the open list), which
// still scrolls when it is taller than its box. Works the same on desktop and mobile.
export default function useScrollLock(active, allowRef) {
  useOverlayLock(active);
  useScrollBlock(active, allowRef);
}

// Only the wheel / touch part, for a list that opens from a text box: it leaves the focus alone.
export function useScrollBlock(active, allowRef) {
  useEffect(() => {
    if (!active) return undefined;
    const block = (e) => {
      const list = allowRef?.current;
      const insideScrollableList = list && list.contains(e.target) && list.scrollHeight > list.clientHeight;
      if (!insideScrollableList) e.preventDefault();
    };
    document.addEventListener('wheel', block, { passive: false });
    document.addEventListener('touchmove', block, { passive: false });
    return () => {
      document.removeEventListener('wheel', block);
      document.removeEventListener('touchmove', block);
    };
  }, [active, allowRef]);
}
