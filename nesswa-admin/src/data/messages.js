// WhatsApp message templates. The admin edits the wording at /admin/settings; the order panel
// fills in the details and opens WhatsApp with the result, where the admin taps send. Nothing is
// sent automatically — see services/whatsapp.js.

export const TEMPLATES = [
  {
    key: 'confirmed',
    label: 'Accepted',
    placeholders: ['name', 'order', 'total'],
    text: 'Hi {name}, thank you for ordering from NESSWA! Your order {order} is accepted. Total {total}. We will pack it fresh and send you the tracking details once it is shipped.',
  },
  {
    key: 'packed',
    label: 'Packed',
    placeholders: ['name', 'order'],
    text: 'Hi {name}, your NESSWA order {order} is packed and will be shipped soon.',
  },
  {
    key: 'shipped',
    label: 'Shipped',
    placeholders: ['name', 'order', 'courier', 'tracking_id', 'tracking_link'],
    text: 'Hi {name}, your NESSWA order {order} is shipped with {courier}. Tracking ID: {tracking_id}. Track it at {tracking_link}',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    placeholders: ['name', 'order', 'exchange_days', 'review_link'],
    text: 'Hi {name}, your NESSWA order {order} is delivered. If any pack arrived damaged, send us a photo here within {exchange_days} days and we will replace it. Enjoying the masala? Please leave us a Google review: {review_link}',
  },
  {
    key: 'exchange',
    label: 'Replacement',
    placeholders: ['name', 'order'],
    text: 'Hi {name}, sorry about the trouble with your NESSWA order {order}. We have started a replacement and will send it out to you soon.',
  },
];

export const templateFor = (key) => TEMPLATES.find((t) => t.key === key);

// The templates as currently saved, with any the admin has not touched falling back to the
// wording above.
export function messageTemplates(settings = {}) {
  const saved = settings.whatsapp ?? {};
  return Object.fromEntries(TEMPLATES.map((t) => [t.key, saved[t.key] || t.text]));
}

// Unknown placeholders are left as-is rather than blanked, so a typo is visible in the preview
// instead of silently eating part of the message.
export function fillTemplate(text, values = {}) {
  return String(text ?? '').replace(/\{(\w+)\}/g, (match, key) => (values[key] == null || values[key] === '' ? match : String(values[key])));
}

// What an order can fill in. Anything the order does not carry (a courier name, say) stays as a
// visible {placeholder} for the admin to complete in WhatsApp before sending.
export function orderValues(order, settings = {}, extra = {}) {
  return {
    name: order.customerName,
    order: `#${order.id}`,
    total: `₹${Number(order.total ?? 0).toLocaleString('en-IN')}`,
    courier: order.courier ?? '',
    tracking_id: order.trackingId || (order.courier ? 'not needed' : ''),
    // Not every courier has a link per parcel; then the message points at the courier's own site.
    tracking_link: order.trackingLink || (order.courier ? `the ${order.courier} website` : ''),
    review_link: settings.reviewLink ?? '',
    exchange_days: settings.exchangeDays ?? '',
    store_address: settings.pickupAddress ?? '',
    ...extra,
  };
}
