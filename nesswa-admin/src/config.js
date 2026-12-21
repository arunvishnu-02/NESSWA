// Starting values for the live settings row (`settings` table, key 'store'). Everything here is
// editable in the dashboard (store details at /admin/settings, delivery at /admin/delivery, the
// announcement bar at /admin/coupons) and these stay as the fallback until a value has been saved.
// Read them through useSettings() rather than importing STORE directly, or an admin's edit will not
// show up. The NESSWA website reads the same row (assets/js/app.js).
export const STORE = {
  name: 'NESSWA',
  area: 'Tiruchirappalli',
  website: 'nesswaelitestore.com',
  phone: '+91 99449 61230',
  whatsapp: '919944961230',
  email: 'hello@nesswaelitestore.com',
  address: '6/164G, Rasampalayam Road, Poonampalayam, Manachanallur, Tiruchirappalli, Tamil Nadu 621009',
  pickupAddress: 'NESSWA, 6/164G, Rasampalayam Road, Poonampalayam, Manachanallur, Tiruchirappalli 621009',
  // Opens Google's "write a review" box for the shop; sent with the Delivered message. Set it at
  // /admin/settings.
  reviewLink: '',
  gstin: '',
  invoicePrefix: 'NW',
  freeDeliveryMin: 499,
  // Days after delivery in which a damaged pack is replaced.
  exchangeDays: 2,
  deliveryFee: 49,
  // Which payment methods are offered at checkout, and the COD rules (/admin/settings). Online
  // payment (UPI, card, net banking) all goes through Razorpay on the website.
  payments: { online: true, cod: true, codFee: 0, codMax: null },
  // The website's announcement bar, editable at /admin/coupons. Blank falls back to defaultBanners().
  banners: { strip1: '', strip2: '', strip3: '', heroBadge: '' },
};

// What the announcement bar says when the admin has not written their own. Built from the live
// delivery settings, so it stays correct when those change.
export const defaultBanners = (settings) => ({
  strip1: settings.freeDeliveryMin == null
    ? 'Fresh masalas delivered across India'
    : `Free shipping on orders above ₹${settings.freeDeliveryMin}`,
  strip2: '',
  strip3: '',
  heroBadge: '',
});
