import { fillTemplate, messageTemplates, orderValues } from '../data/messages';
import { STORE } from '../config';

// The dashboard never sends anything itself: these build wa.me links that open WhatsApp with the
// message ready, and the admin taps send.
const digits = (v) => String(v ?? '').replace(/\D/g, '');
const link = (number, message) => `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`;

// `to` is the customer's number when messaging them from the order panel, and the store's own
// number otherwise.
export function chatLink(message = '', to) {
  const number = digits(to).length >= 10 ? `91${digits(to).slice(-10)}` : STORE.whatsapp;
  return link(number, message);
}

// The message an admin sends when starting a replacement from the order panel. The wording comes
// from the "Replacement" template at /admin/settings; this only fills in the details.
export function exchangeStartedMessage(order, exchange, settings) {
  const item = exchange.items[0];
  const text = messageTemplates(settings).exchange;
  return fillTemplate(text, orderValues(order, settings, { size: item?.toSize ?? '' }));
}
