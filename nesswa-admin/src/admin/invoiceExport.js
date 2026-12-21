// Builds the order invoice as a PDF file and downloads it. jspdf is loaded only when the button is
// clicked, so the rest of the dashboard stays light.
//
// Amounts are written "Rs. 1,299": the PDF's built-in font has no ₹ sign.
const rs = (n) => `Rs. ${Number(n ?? 0).toLocaleString('en-IN')}`;

export async function exportInvoice({ order, store, subtotal, payment, pickup }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;
  const R = W - M;
  const text = (t, x, y, o) => doc.text(String(t ?? ''), x, y, o);
  const font = (style, size, grey = 0) => { doc.setFont('helvetica', style).setFontSize(size).setTextColor(grey); };
  const rule = (y, w = 0.6, grey = 200) => { doc.setDrawColor(grey).setLineWidth(w).line(M, y, R, y); };
  const lines = (t, width) => doc.splitTextToSize(String(t ?? ''), width);

  // ---- header: shop on the left, invoice details on the right
  let y = M + 10;
  font('bold', 22); text(store.name || 'NESSWA', M, y);
  y += 16;
  font('normal', 9, 70);
  for (const l of lines(store.address, 280)) { text(l, M, y); y += 12; }
  text([store.phone, store.email].filter(Boolean).join('  ·  '), M, y); y += 12;
  if (store.gstin) { text(`GSTIN: ${store.gstin}`, M, y); y += 12; }
  const leftEnd = y;

  font('bold', 20); doc.setCharSpace(3); text('INVOICE', R, M + 10, { align: 'right' }); doc.setCharSpace(0);
  const meta = [['Order no.', `#${order.id}`], ['Date', order.placedAt], ['Payment', payment]];
  let my = M + 32;
  for (const [k, v] of meta) {
    font('normal', 9, 110); text(k, R - 130, my, { align: 'right' });
    font('bold', 9); text(v, R, my, { align: 'right' });
    my += 14;
  }
  y = Math.max(leftEnd, my) + 6;
  rule(y, 1.5, 0); y += 24;

  // ---- bill to / ship to
  const colB = W / 2 + 10;
  font('bold', 8, 110);
  doc.setCharSpace(1.2); text('BILL TO', M, y); text(pickup ? 'PICKUP' : 'SHIP TO', colB, y); doc.setCharSpace(0);
  let ly = y + 14;
  font('bold', 11); text(order.customerName, M, ly); ly += 14;
  font('normal', 10); text(order.mobile, M, ly); ly += 14;
  if (order.email) { text(order.email, M, ly); ly += 14; }
  let ry = y + 14;
  font('normal', 10);
  for (const l of lines(order.address, R - colB)) { text(l, colB, ry); ry += 14; }
  y = Math.max(ly, ry) + 14;

  // ---- items table
  const X = { no: M + 8, item: M + 34, pack: 330, qty: 440, amt: R - 8 };
  const head = () => {
    doc.setFillColor(240, 240, 240).rect(M, y, R - M, 24, 'F');
    doc.setDrawColor(0).setLineWidth(0.8).line(M, y, R, y).line(M, y + 24, R, y + 24);
    font('bold', 8, 40); doc.setCharSpace(0.8);
    text('#', X.no, y + 15); text('ITEM', X.item, y + 15); text('PACK', X.pack, y + 15);
    text('QTY', X.qty, y + 15, { align: 'right' }); text('AMOUNT', X.amt, y + 15, { align: 'right' });
    doc.setCharSpace(0);
    y += 24;
  };
  head();
  (order.items ?? []).forEach((i, n) => {
    const name = lines(i.name, X.pack - X.item - 14);
    const h = Math.max(name.length * 13, 13) + 14;
    if (y + h > H - 160) { doc.addPage(); y = M; head(); }
    font('normal', 10, 110); text(n + 1, X.no, y + 17);
    font('normal', 10);
    name.forEach((l, k) => text(l, X.item, y + 17 + k * 13));
    text(i.variant ?? '', X.pack, y + 17);
    text(i.qty, X.qty, y + 17, { align: 'right' });
    text(rs(i.price), X.amt, y + 17, { align: 'right' });
    y += h;
    rule(y, 0.5, 220);
  });

  // ---- totals, right aligned
  if (y + 130 > H - 60) { doc.addPage(); y = M; }
  y += 22;
  const tx = R - 220;
  const total = (label, value, bold = false) => {
    font(bold ? 'bold' : 'normal', bold ? 13 : 10);
    text(label, tx, y); text(value, R - 8, y, { align: 'right' });
    y += bold ? 20 : 17;
  };
  total('Subtotal', rs(subtotal));
  if (order.discount > 0) total(`Discount${order.couponCode ? ` (${order.couponCode})` : ''}`, `- ${rs(order.discount)}`);
  total('Delivery', order.deliveryFee ? rs(order.deliveryFee) : 'Free');
  if (order.codFee > 0) total('COD charge', rs(order.codFee));
  y += 2;
  doc.setDrawColor(0).setLineWidth(1.5).line(tx, y - 12, R, y - 12);
  y += 6;
  total('Total', rs(order.total ?? subtotal), true);

  // ---- footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p += 1) {
    doc.setPage(p);
    rule(H - 52, 0.5, 220);
    font('normal', 9, 110);
    text(`Thank you for shopping with ${store.name || 'NESSWA'}.`, W / 2, H - 36, { align: 'center' });
    if (pages > 1) text(`Page ${p} of ${pages}`, R, H - 36, { align: 'right' });
  }

  doc.save(`${(store.name || 'nesswa').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-invoice-${order.id}.pdf`);
}
