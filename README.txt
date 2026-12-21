NESSWA STORE  —  simple website (no WordPress needed)
=====================================================

WHAT'S INSIDE
  index.html, shop.html, product.html, about.html, contact.html,
  cart.html, checkout.html, account.html, order-success.html, policies.html
  admin/                  <- the admin dashboard (nesswaelitestore.com/admin)
  assets/js/settings.js   <- your phone, WhatsApp, email, Razorpay key, shipping, coupons
  assets/js/products.js   <- your products, sizes, PRICES and photos
  assets/img/             <- your logo and product photos (already included)

BEFORE GOING LIVE (10 minutes)
  1. Open assets/js/products.js in Notepad. Change every "price" to your real price.
     (Your WooCommerce export had all prices as ₹1, so sample prices are in there now.)
  2. Product photos and your logo are already inside the zip (assets/img). Nothing to download.
     (Prices: only the Rs 9 and Rs 13 sachets are real, from the packs. Everything else is sample.)
  3. Open assets/js/settings.js. Fill in phone, whatsapp, email, address.
  4. Razorpay (optional): paste your Key Id in razorpayKeyId.
     In Razorpay Dashboard set Payment Capture to "Automatic".
     Always confirm the amount in Razorpay before shipping an online order.

PUT IT ON nesswaelitestore.com (Hostinger or any hosting)
  1. Log in to your hosting panel -> File Manager -> public_html.
  2. Move the old WordPress files to a backup folder (or ask your host to remove WordPress).
  3. Upload nesswa-site.zip into public_html and click "Extract".
     index.html must sit directly inside public_html.
  4. Open nesswaelitestore.com. Done.
  To change anything later: edit the file, upload it again, overwrite.

PAYMENTS + ORDER EMAIL STEPS: see SETUP-GUIDE.txt

ADMIN DASHBOARD (orders, products, prices, stock, coupons, reports): see DASHBOARD-SETUP.txt
  Once it is set up, prices, products and shipping are changed in the dashboard,
  not in products.js / settings.js.

HOW ORDERS REACH YOU
  - Every order is emailed to "orderEmail" in settings.js (via FormSubmit, free).
    The FIRST order sends you an "Activate form" email: click it once.
  - The customer also gets a "Send order on WhatsApp" button.
  - Customers must log in / register before checkout. Accounts and order history
    are saved in the customer's own browser (no server needed). For accounts that
    work across devices, add a free Supabase backend later.
