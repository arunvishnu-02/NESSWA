// The status pill colours used across the dashboard. The steps themselves are in data/orderStatus.js.
export { AWAITING_PAYMENT, STATUSES, statusLabel } from '../data/orderStatus';

const CLASS_BY_STATUS = {
  'Awaiting payment': 'stCancelled',
  Processing: 'stPlaced',
  Accepted: 'stAccepted',
  Shipped: 'stShipped',
  Delivered: 'stDelivered',
  Cancelled: 'stCancelled',
};

export const statusClass = (status, styles) => styles[CLASS_BY_STATUS[status] ?? 'stPlaced'];
