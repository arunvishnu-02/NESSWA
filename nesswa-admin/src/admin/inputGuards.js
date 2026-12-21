// Rules for what can be typed into the dashboard's fields, installed once for the whole page
// (main.jsx). Fields opt in with a `data-only` attribute; number fields are handled automatically.
//
//   <input data-only="phone" />   digits only, a pasted "+91 98765 43210" becomes 9876543210, max 10
//   <input data-only="digits" />  digits only (combine with maxLength, e.g. a PIN code)
//   <input data-only="code" />    letters, numbers, - and _, forced to CAPITALS (coupon codes)
//   <input data-only="gstin" />   letters and numbers, CAPITALS
//   <input data-only="name" />    letters, spaces and . ' -   (people's names)
//   <input data-only="email" />   no spaces
//
// Number fields (type="number") never take e, +, -, . or , (whole numbers only), ignore the scroll
// wheel, cannot go above their `max`, and are limited to 9 digits.
import { digitsOnly } from './formBits';

const RULES = {
  phone: { keep: /\d/, normalise: (t) => digitsOnly(t, 10) },
  digits: { keep: /\d/ },
  code: { keep: /[A-Za-z0-9_-]/, upper: true },
  gstin: { keep: /[A-Za-z0-9]/, upper: true },
  name: { keep: /[\p{L}\s.'-]/u },
  email: { keep: /\S/ },
};

const clean = (rule, text) => {
  let out = rule.normalise ? rule.normalise(text) : [...text].filter((c) => rule.keep.test(c)).join('');
  if (rule.upper) out = out.toUpperCase();
  return out;
};

// Sets a value the way typing would, so React's onChange still fires with it.
const setNative = (el, value) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
};

let installed = false;
export function installInputGuards() {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  // Typing and pasting into a field that has a rule.
  document.addEventListener('beforeinput', (e) => {
    const el = e.target;
    const rule = el?.dataset && RULES[el.dataset.only];
    if (!rule || !/^insert(Text|FromPaste|FromDrop|Replacement)$/.test(e.inputType)) return;
    const text = e.data ?? e.dataTransfer?.getData('text');
    if (text == null) return;
    const out = clean(rule, text);
    if (out === text) return;                       // already fine: let it through
    e.preventDefault();
    if (out) document.execCommand('insertText', false, out);
  }, true);

  // Number fields: keys that make no sense in a whole number.
  document.addEventListener('keydown', (e) => {
    const el = e.target;
    if (el?.tagName !== 'INPUT' || el.type !== 'number' || e.ctrlKey || e.metaKey) return;
    if (['e', 'E', '+', '-', '.', ','].includes(e.key)) e.preventDefault();
  }, true);

  // Number fields: cap the size, and never above `max`.
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el?.tagName !== 'INPUT' || el.type !== 'number') return;
    let v = el.value;
    if (v === '') return;
    if (v.length > 9) v = v.slice(0, 9);
    if (el.max !== '' && Number(v) > Number(el.max)) v = String(el.max);
    if (v !== el.value) setNative(el, v);
  }, true);

  // The scroll wheel must not change a number that is being typed in.
  document.addEventListener('wheel', (e) => {
    const el = document.activeElement;
    if (el?.tagName === 'INPUT' && el.type === 'number' && el === e.target) el.blur();
  }, { passive: true });
}
