/**
 * Receipt utilities
 * - generateReceiptNumber(): unique receipt ID
 * - buildReceiptHTML(): simple, Android-print-safe HTML for expo-print
 */

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatMonth(monthStr) {
  if (!monthStr) return '';
  const [yr, mo] = monthStr.split('-').map(Number);
  return `${MONTH_NAMES[mo - 1]} ${yr}`;
}

export function formatDate(isoStr) {
  if (!isoStr) return 'N/A';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return 'N/A';
  const day = String(d.getDate()).padStart(2, '0');
  const mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()];
  return `${day} ${mon} ${d.getFullYear()}`;
}

export function generateReceiptNumber() {
  const now = new Date();
  const date = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}`;
  const rand = (Date.now() ^ Math.floor(Math.random() * 0xFFFFFF))
    .toString(16).toUpperCase().slice(-6).padStart(6, '0');
  return `RCT-${date}-${rand}`;
}

/**
 * Build receipt HTML.
 * IMPORTANT: Kept intentionally simple for Android's print WebView:
 *   - No emoji
 *   - No CSS gradients
 *   - No 8-digit hex colors (use rgba() instead)
 *   - No flexbox (use table layout)
 *   - Rupee as HTML entity &#8377;
 */
export function buildReceiptHTML({
  receiptNumber,
  studentName,
  studentClass,
  studentPhone,
  parentName,
  month,
  status,
  amountDue,
  amountPaid,
  paidAt,
  notes,
  instituteName,
  teacherName,
  teacherEmail,
}) {
  const isPaid     = status === 'full';
  const statusClr  = isPaid ? '#00C896' : '#FFB830';
  const statusText = isPaid ? 'FULL PAYMENT' : 'PARTIAL PAYMENT (HALF)';
  const balance    = Math.max(0, amountDue - amountPaid);
  const fmt        = (n) => '&#8377;' + Number(n ?? 0).toLocaleString('en-IN');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Receipt ${receiptNumber}</title>
<style>
  body {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 13px;
    color: #1a1a2e;
    background: #f4f3ff;
    margin: 0;
    padding: 20px;
  }
  .card {
    max-width: 500px;
    margin: 0 auto;
    background: #ffffff;
    border-radius: 12px;
    border: 1px solid #ddd;
    overflow: hidden;
  }
  /* ── Header ── */
  .header {
    background-color: #6c63ff;
    padding: 24px 24px 18px;
    text-align: center;
  }
  .header-label {
    font-size: 11px;
    font-weight: bold;
    color: rgba(255,255,255,0.8);
    letter-spacing: 2px;
    text-transform: uppercase;
    margin-bottom: 4px;
  }
  .header-institute {
    font-size: 20px;
    font-weight: bold;
    color: #ffffff;
    margin-bottom: 2px;
  }
  .header-tagline {
    font-size: 11px;
    color: rgba(255,255,255,0.7);
    margin-bottom: 14px;
  }
  .receipt-num {
    display: inline-block;
    background: rgba(255,255,255,0.2);
    border: 1px solid rgba(255,255,255,0.4);
    border-radius: 20px;
    padding: 5px 16px;
    font-size: 11px;
    font-weight: bold;
    color: #ffffff;
  }
  /* ── Status bar ── */
  .status-bar {
    background-color: #f9f9f9;
    border-bottom: 2px solid ${statusClr};
    padding: 10px 24px;
  }
  .status-table { width: 100%; border-collapse: collapse; }
  .status-pill {
    display: inline-block;
    background-color: rgba(0,0,0,0.05);
    border: 1px solid ${statusClr};
    border-radius: 12px;
    padding: 4px 12px;
    font-size: 11px;
    font-weight: bold;
    color: ${statusClr};
    text-transform: uppercase;
  }
  .status-date { font-size: 11px; color: #64748b; font-weight: 600; text-align: right; }
  /* ── Body ── */
  .body { padding: 20px 24px; }
  .section-title {
    font-size: 10px;
    font-weight: bold;
    color: #a0aec0;
    letter-spacing: 1.5px;
    text-transform: uppercase;
    padding-bottom: 6px;
    border-bottom: 1px solid #eee;
    margin-bottom: 8px;
    margin-top: 18px;
  }
  .section-title.first { margin-top: 0; }
  /* ── Info rows ── */
  .info-table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
  .info-table td {
    padding: 6px 0;
    font-size: 13px;
    border-bottom: 1px solid #f5f5f5;
    vertical-align: top;
  }
  .info-table tr:last-child td { border-bottom: none; }
  .info-table .lbl { color: #64748b; font-weight: 600; width: 40%; }
  .info-table .val { color: #1a1a2e; font-weight: 700; text-align: right; }
  /* ── Amount box ── */
  .amount-box {
    background-color: #f8f7ff;
    border: 1px solid #e0dcff;
    border-radius: 10px;
    padding: 14px 16px;
    margin-top: 18px;
  }
  .amount-table { width: 100%; border-collapse: collapse; }
  .amount-table td { padding: 5px 0; font-size: 13px; }
  .amount-table .a-lbl { color: #64748b; font-weight: 600; }
  .amount-table .a-val { text-align: right; font-weight: bold; color: #1a1a2e; font-size: 14px; }
  .amount-table .a-paid { text-align: right; font-weight: bold; color: ${statusClr}; font-size: 17px; }
  .amount-table .a-bal  { text-align: right; font-weight: bold; color: ${balance > 0 ? '#FF4D6A' : '#a0aec0'}; font-size: 13px; }
  .amount-divider { border: none; border-top: 1px dashed #ddd; margin: 4px 0; }
  /* ── Notes ── */
  .notes-box {
    background-color: #f8f7ff;
    border-left: 3px solid #6c63ff;
    border-radius: 0 8px 8px 0;
    padding: 8px 12px;
    margin-top: 14px;
    font-size: 12px;
    color: #64748b;
  }
  /* ── Footer ── */
  .footer {
    background-color: #f8f7ff;
    border-top: 1px solid #e8e6ff;
    padding: 12px 24px;
    text-align: center;
  }
  .footer-text { font-size: 10px; color: #a0aec0; line-height: 1.6; }
  .footer-brand { font-size: 11px; font-weight: bold; color: #6c63ff; margin-top: 4px; }
</style>
</head>
<body>
<div class="card">

  <!-- Header -->
  <div class="header">
    <div class="header-label">Fee Receipt</div>
    <div class="header-institute">${instituteName || 'EduLedger'}</div>
    <div class="header-tagline">Official Payment Receipt</div>
    <div class="receipt-num">${receiptNumber}</div>
  </div>

  <!-- Status bar -->
  <div class="status-bar">
    <table class="status-table">
      <tr>
        <td><span class="status-pill">${statusText}</span></td>
        <td class="status-date">Date: ${formatDate(paidAt || new Date().toISOString())}</td>
      </tr>
    </table>
  </div>

  <!-- Body -->
  <div class="body">

    <!-- Student details -->
    <div class="section-title first">Student Details</div>
    <table class="info-table">
      <tr><td class="lbl">Name</td><td class="val">${studentName || '-'}</td></tr>
      <tr><td class="lbl">Class</td><td class="val">${studentClass || '-'}</td></tr>
      <tr><td class="lbl">Phone</td><td class="val">${studentPhone || '-'}</td></tr>
      ${parentName ? `<tr><td class="lbl">Parent</td><td class="val">${parentName}</td></tr>` : ''}
    </table>

    <!-- Payment details -->
    <div class="section-title">Payment Details</div>
    <table class="info-table">
      <tr><td class="lbl">Month</td><td class="val">${formatMonth(month)}</td></tr>
      <tr><td class="lbl">Type</td><td class="val">${isPaid ? 'Full Payment' : 'Partial (Half)'}</td></tr>
      <tr><td class="lbl">Receipt No.</td><td class="val">${receiptNumber}</td></tr>
      <tr><td class="lbl">Date</td><td class="val">${formatDate(paidAt || new Date().toISOString())}</td></tr>
    </table>

    <!-- Amount box -->
    <div class="amount-box">
      <table class="amount-table">
        <tr>
          <td class="a-lbl">Monthly Fee</td>
          <td class="a-val">${fmt(amountDue)}</td>
        </tr>
        <tr><td colspan="2"><hr class="amount-divider" /></td></tr>
        <tr>
          <td class="a-lbl">Amount Paid</td>
          <td class="a-paid">${fmt(amountPaid)}</td>
        </tr>
        <tr><td colspan="2"><hr class="amount-divider" /></td></tr>
        <tr>
          <td class="a-lbl">Balance</td>
          <td class="a-bal">${balance > 0 ? fmt(balance) : 'Cleared'}</td>
        </tr>
      </table>
    </div>

    ${notes ? `<div class="notes-box">Note: ${notes}</div>` : ''}

  </div>

  <!-- Footer -->
  <div class="footer">
    <div class="footer-text">
      Computer-generated receipt. No signature required.<br/>
      Issued by: ${teacherName || 'Administrator'}${teacherEmail ? ' | ' + teacherEmail : ''}
    </div>
    <div class="footer-brand">Powered by EduLedger</div>
  </div>

</div>
</body>
</html>`;
}
