import { cityOf } from '../services/orders';

// Customers are derived from orders rather than from the profiles table: most people check out as
// guests and never create an account, but the shop still knows them. The mobile number is the
// identity that holds across a customer's orders, so it is the key here and on customer_notes.
// A profile, when there is one, only adds the join date.

const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const CUSTOMER_TABS = ['All', 'Repeat buyers'];

export const SORTS = {
  recent: 'Sort: Last order',
  spent: 'Sort: Total spent',
  orders: 'Sort: Orders',
  name: 'Sort: Name',
};

const dayMonth = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
const monthYear = (d) => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
export const initialsOf = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('').toUpperCase() || '?';

export function buildCustomers(orders, profiles = [], contacts = []) {
  const byMobile = new Map();
  const profileByMobile = new Map();
  const contactByMobile = new Map(contacts.map((r) => [r.mobile, r]));
  for (const p of profiles) if (p.mobile) profileByMobile.set(String(p.mobile).slice(-10), p);

  // Cancelled orders still tell you who the customer is, but they are not spend.
  for (const order of orders) {
    const mobile = String(order.mobile ?? '').slice(-10);
    if (!mobile) continue;
    const placed = new Date(order.createdAt);
    const entry = byMobile.get(mobile) ?? {
      mobile,
      name: order.customerName,
      city: '',
      orders: 0,
      spent: 0,
      lastCountedAt: null,
      lastAnyAt: placed,
      firstOrderAt: placed,
      address: order.address,
      uid: order.uid ?? null,
      history: [],
    };

    const counts = !['Cancelled', 'Awaiting payment'].includes(order.status);
    entry.orders += counts ? 1 : 0;
    entry.spent += counts ? (order.total ?? 0) : 0;
    // "Last order" means their last real one — a cancelled order is not a purchase, so it does not
    // make a lapsed customer look recent. It still shows in their history below.
    if (counts && (!entry.lastCountedAt || placed > entry.lastCountedAt)) {
      entry.lastCountedAt = placed;
      entry.name = order.customerName || entry.name;
      entry.address = order.address || entry.address;
    }
    if (placed > entry.lastAnyAt) entry.lastAnyAt = placed;
    if (placed < entry.firstOrderAt) entry.firstOrderAt = placed;
    if (order.uid) entry.uid = order.uid;
    if (!entry.city) entry.city = order.deliveryType === 'Store pickup' ? '' : cityOf(order);
    entry.history.push(order);

    byMobile.set(mobile, entry);
  }

  return [...byMobile.values()].map((c) => {
    const profile = profileByMobile.get(c.mobile);
    // Someone whose only orders were cancelled still needs a date to sort and show.
    const lastOrderAt = c.lastCountedAt ?? c.lastAnyAt;
    // Staff edits win over what the customer typed at checkout. `mobile` stays the original key.
    const contact = contactByMobile.get(c.mobile);
    const address = contact?.address || c.address;
    const city = contact?.address ? (contact.address.split(',').slice(-2, -1)[0]?.trim() ?? '') : c.city;
    return {
      ...c,
      address,
      city,
      phone: contact?.phone || c.mobile,
      lastOrderAt,
      type: c.orders > 1 ? 'Repeat' : 'New',
      avg: c.orders ? Math.round(c.spent / c.orders) : 0,
      lastOrder: dayMonth(lastOrderAt),
      since: monthYear(profile?.created_at ? new Date(profile.created_at) : c.firstOrderAt),
      registered: Boolean(profile),
      history: [...c.history].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    };
  });
}

export function filterCustomers(customers, tab) {
  if (tab === 'Repeat buyers') return customers.filter((c) => c.orders > 1);
  return customers;
}

export function searchCustomers(customers, term) {
  const q = term.trim().toLowerCase();
  if (!q) return customers;
  return customers.filter((c) => `${c.name} ${c.mobile} ${c.phone} ${c.city}`.toLowerCase().includes(q));
}

export function sortCustomers(customers, sort) {
  const list = [...customers];
  if (sort === 'spent') return list.sort((a, b) => b.spent - a.spent);
  if (sort === 'orders') return list.sort((a, b) => b.orders - a.orders);
  if (sort === 'name') return list.sort((a, b) => a.name.localeCompare(b.name));
  return list.sort((a, b) => b.lastOrderAt - a.lastOrderAt);
}

export const countFor = (customers, tab) => filterCustomers(customers, tab).length;

export const itemsIn = (order) => order.items?.reduce((n, i) => n + (i.qty ?? 0), 0) ?? 0;

export const orderDayMonth = (order) => dayMonth(new Date(order.createdAt));

// "2 days ago" style recency, used to show how warm a customer is at a glance.
export function lastSeen(customer) {
  const days = Math.floor((Date.now() - customer.lastOrderAt.getTime()) / DAY);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  if (days < 365) return `${Math.round(days / 30)} months ago`;
  return 'over a year ago';
}
