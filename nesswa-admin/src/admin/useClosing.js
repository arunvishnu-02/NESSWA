import { useCallback, useEffect, useRef, useState } from 'react';

// Lets an overlay play its closing animation before it is removed. `onClose` is what the parent
// does to remove the overlay; `request` starts the animation and calls it when the animation ends.
// Everything inside the overlay (X button, Esc, click outside, Save) should call `request`.
// `request(fn)` runs `fn` at the end instead, for a confirmation that acts and closes.
export const CLOSE_MS = 220;

export default function useClosing(onClose) {
  const [closing, setClosing] = useState(false);
  const latest = useRef(onClose);
  const timer = useRef(null);
  const busy = useRef(false);
  latest.current = onClose;

  useEffect(() => () => clearTimeout(timer.current), []);

  const request = useCallback((fn) => {
    if (busy.current) return;
    busy.current = true;
    setClosing(true);
    const run = typeof fn === 'function' ? fn : () => latest.current();
    timer.current = setTimeout(run, CLOSE_MS);
  }, []);

  return [closing, request];
}
