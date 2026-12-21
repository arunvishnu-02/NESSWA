// The steps an order goes through, shared by the dashboard, the shop pages and the server.
// Every move is made by hand in the dashboard; no courier service is connected.
//
//   Processing (new, not looked at yet) -> Accepted -> Shipped -> Delivered
//
// 'Awaiting payment' is set by the server only. 'Cancelled' sits outside the steps.
export const AWAITING_PAYMENT = 'Awaiting payment';
export const STATUSES = ['Processing', 'Accepted', 'Shipped', 'Delivered', 'Cancelled'];
export const STEPS = ['Processing', 'Accepted', 'Shipped', 'Delivered'];

export const isPickup = (order) => order?.deliveryType === 'Store pickup';

// The words people read. A pickup order is never shipped, so those two steps read differently.
export function statusLabel(status, { pickup = false, admin = false } = {}) {
  if (status === 'Processing') return admin ? 'New' : 'Order received';
  if (pickup && status === 'Shipped') return 'Ready to collect';
  if (pickup && status === 'Delivered') return 'Collected';
  return status;
}

export const nextStep = (status) => STEPS[STEPS.indexOf(status) + 1 || STEPS.length] ?? null;

export const OWN_DELIVERY = 'Own delivery';
export const COURIERS = ['ST Courier', 'DTDC', 'Professional Couriers', 'Delhivery', 'India Post', 'Blue Dart', OWN_DELIVERY];

// What the Shipped popup collects. Returns { value } or { error }.
export function readShipping(raw) {
  const text = (v, max) => String(v ?? '').trim().slice(0, max);
  const value = { courier: text(raw?.courier, 60), trackingId: text(raw?.trackingId, 60), trackingLink: text(raw?.trackingLink, 300) };
  if (!value.courier) return { error: 'Choose or type the courier name.' };
  if (!value.trackingId && value.courier !== OWN_DELIVERY) return { error: 'Enter the tracking ID from the courier receipt.' };
  if (value.trackingLink && !/^https?:\/\/[^\s"<>]+$/i.test(value.trackingLink)) return { error: 'The tracking link must start with https://' };
  return { value };
}
