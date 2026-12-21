import { inr } from '../data/products';

// The Reports page exports the same figures two ways: a workbook with one sheet per breakdown
// (for anyone who wants to pivot it) and a flat PDF (for printing or sending on WhatsApp).
//
// Both libraries are imported dynamically, on the click that needs them. Bundled statically they
// add ~700KB to the entry chunk that every shopper downloads to look at the dashboard, for two buttons
// behind the admin login.

const fileStamp = () => new Date().toISOString().slice(0, 10);

const sheets = (report, rangeLabel) => [
  ['Summary', [
    ['Range', rangeLabel],
    ['Revenue', report.revenue],
    ['Orders', report.orderCount],
    ['Pieces sold', report.pieces],
    ['Replacements', report.exchanges],
  ]],
  ['Sales by week', [['Period', 'Paid online', 'Cash on delivery'], ...report.weeks.map((w) => [w.label, w.online, w.cod])]],
  ['Best sellers', [['Product', 'Qty', 'Revenue'], ...report.bestSellers.map((p) => [p.name, p.qty, p.revenue])]],
  ['Sizes sold', [['Size', 'Pieces'], ...report.sizes.map((s) => [s.size, s.qty])]],
  ['Payment methods', [['Method', 'Orders', 'Share %'], ...report.payments.map((p) => [p.method, p.count, p.pct])]],
  ['Top cities', [['City', 'Orders', 'Share %'], ...report.cities.map((c) => [c.name, c.count, c.pct])]],
  ['Top customers', [['Customer', 'Type', 'City', 'Orders', 'Spend'], ...report.customers.map((c) => [c.name, c.kind, c.city, c.orders, c.spend])]],
  ['Replacements', [['Reason', 'Count'], ...report.exchangeReasons.map((r) => [r.reason, r.count])]],
];

export async function exportExcel(report, rangeLabel) {
  const XLSX = await import('xlsx');
  const book = XLSX.utils.book_new();
  for (const [name, rows] of sheets(report, rangeLabel)) {
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), name.slice(0, 31));
  }
  XLSX.writeFile(book, `nesswa-report-${fileStamp()}.xlsx`);
}

// The PDF's built-in font has no rupee sign, so amounts in the PDF read "Rs. 1,299".
const pdfInr = (n) => inr(n).replace('₹', 'Rs. ');

export async function exportPdf(report, rangeLabel) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 40;
  const width = doc.internal.pageSize.getWidth();
  const bottom = doc.internal.pageSize.getHeight() - margin;
  let y = margin;

  const page = (needed = 16) => {
    if (y + needed > bottom) { doc.addPage(); y = margin; }
  };
  const heading = (text) => {
    page(30);
    y += 10;
    doc.setFont('helvetica', 'bold').setFontSize(12).text(text, margin, y);
    y += 14;
  };
  const row = (left, right) => {
    page();
    doc.setFont('helvetica', 'normal').setFontSize(10).text(String(left), margin, y);
    doc.text(String(right), width - margin, y, { align: 'right' });
    y += 15;
  };

  doc.setFont('helvetica', 'bold').setFontSize(18).text('NESSWA — Report', margin, y);
  y += 18;
  doc.setFont('helvetica', 'normal').setFontSize(10).text(rangeLabel, margin, y);
  y += 6;

  heading('Summary');
  row('Revenue', pdfInr(report.revenue));
  row('Orders', report.orderCount);
  row('Pieces sold', report.pieces);
  row('Replacements', report.exchanges);

  heading('Sales by week');
  for (const w of report.weeks) row(w.label, `Online ${pdfInr(w.online)} · COD ${pdfInr(w.cod)}`);

  heading('Best sellers');
  for (const p of report.bestSellers) row(`${p.name} (${p.qty})`, pdfInr(p.revenue));

  if (report.sizes.length) {
    heading('Sizes sold');
    for (const s of report.sizes) row(s.size, `${s.qty} pcs`);
  }

  heading('Payment methods');
  for (const p of report.payments) row(p.method, `${p.count} orders · ${p.pct}%`);

  heading('Top cities');
  for (const c of report.cities) row(c.name, `${c.count} orders · ${c.pct}%`);

  heading('Top customers');
  for (const c of report.customers) row(`${c.name} (${c.kind}${c.city ? ` · ${c.city}` : ''})`, pdfInr(c.spend));

  if (report.exchangeReasons.length) {
    heading('Exchanges');
    for (const r of report.exchangeReasons) row(r.reason, r.count);
  }

  doc.save(`nesswa-report-${fileStamp()}.pdf`);
}
