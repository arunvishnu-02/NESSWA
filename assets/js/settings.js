/* =====================================================================
   NESSWA STORE SETTINGS  —  edit this file to change your shop details
   (open it in Notepad / TextEdit, change the text inside the quotes, save)
   ===================================================================== */
window.NESSWA_SETTINGS = {
  storeName: "Nesswa",
  tagline: "Pure Masala",

  // Contact details shown on the site
  phone: "+91 99449 61230",
  whatsapp: "919944961230",        // country code + number, digits only (used for WhatsApp buttons and orders)
  email: "hello@nesswaelitestore.com",
  address: "6/164G, Rasampalayam Road, Poonampalayam, Manachanallur, Tiruchirappalli, Tamil Nadu 621009",
  hours: "Mon to Sat, 9:30 AM to 6:30 PM",
  instagram: "https://instagram.com/perricofoods",
  facebook: "https://www.facebook.com/NESSWAmasala",
  youtube: "https://www.youtube.com/@PerricoFoods",

  // ---- ORDER EMAILS ----
  // Every new order and contact message is emailed to this address (free, via FormSubmit.co).
  // Customers also get a thank-you email automatically.
  // ONE-TIME STEP: after you go live, place one test order. FormSubmit sends an
  // "Activate Form" email to this address. Click the button inside it once. Done.
  // (Check the Spam folder if you don't see it.)
  orderEmail: "hello@nesswaelitestore.com",   // <- CHANGE to your real email

  // ---- ONLINE PAYMENT (Razorpay: UPI, GPay, PhonePe, cards, netbanking) ----
  // 1. Create an account at razorpay.com and finish KYC.
  // 2. Dashboard -> Account & Settings -> API Keys -> Generate Key.
  // 3. Copy ONLY the "Key Id" (starts with rzp_test_ or rzp_live_) and paste it below.
  //    NEVER paste the Key Secret anywhere on this site.
  // Use rzp_test_... first to try fake payments, then switch to rzp_live_...
  // Leave "" to accept Cash on Delivery only (the Pay Online option stays hidden).
  razorpayKeyId: "rzp_live_U6iEsgUb5XfJXs",                          // <- e.g. "rzp_test_AbCdEf123456"

  // Cash on Delivery on / off
  codEnabled: true,
  codFee: 0,                       // extra ₹ charged for COD (0 = free)

  // Shipping
  freeShippingAbove: 499,          // ₹ order value for free shipping
  shippingFee: 49,                 // ₹ shipping below that

  // Discount codes:  CODE: percent off
  coupons: { NESSWA10: 10 },

  announcement: "🌶️ Free shipping on orders above ₹499 &nbsp;|&nbsp; Use code <strong>NESSWA10</strong> for 10% off your first order"
};
