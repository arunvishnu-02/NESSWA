// Hover effects only where hovering exists: a wide screen with a mouse. On phones and tablets a tap
// leaves the "hover" style stuck on the button, and the dashboard looks wrong. This moves every
// :hover rule into a media query that is false on touch screens and in the mobile layout (860px
// and narrower, the dashboard's mobile breakpoint). Desktop behaves exactly as before.
const DESKTOP_HOVER = '(hover: hover) and (min-width: 861px)';

export default function hoverOnlyOnDesktop() {
  return {
    postcssPlugin: 'hover-only-on-desktop',
    Once(root, { AtRule }) {
      const skip = (node) => {
        for (let p = node.parent; p; p = p.parent) {
          if (p.type !== 'atrule') continue;
          if (/keyframes$/.test(p.name)) return true;                                   // animation steps
          if (p.name === 'media' && p.params.includes('hover: hover')) return true;     // already wrapped
        }
        return false;
      };
      root.walkRules((rule) => {
        if (skip(rule)) return;
        const hover = rule.selectors.filter((s) => s.includes(':hover'));
        if (!hover.length) return;
        const plain = rule.selectors.filter((s) => !s.includes(':hover'));
        const wrapped = rule.clone({ selectors: hover });
        const media = new AtRule({ name: 'media', params: DESKTOP_HOVER });
        media.append(wrapped);
        rule.after(media);
        if (plain.length) rule.selectors = plain; else rule.remove();
      });
    },
  };
}
hoverOnlyOnDesktop.postcss = true;
