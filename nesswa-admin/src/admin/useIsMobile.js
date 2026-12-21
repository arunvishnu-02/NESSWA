import { useEffect, useState } from 'react';

// True while the admin is in its mobile layout (the width where the sidebar becomes a drawer and
// the app bar shows — keep in step with the 860px breakpoint in admin.module.css).
const QUERY = '(max-width: 860px)';

export default function useIsMobile() {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(QUERY);
    const onChange = () => setMobile(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return mobile;
}
