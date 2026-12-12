const bank = require('./bankDetails');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const payLink = (user) => `${(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '')}/${user.userType === 'business' ? 'business' : 'personal'}/dashboard?tab=payment`;

const base = (content, title) => `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1.0"/>
<title>${title}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box;}
body{font-family:Arial,'Helvetica Neue',sans-serif;background:#f1f5f9;color:#334155;-webkit-font-smoothing:antialiased;}
.wrap{max-width:580px;margin:0 auto;padding:28px 16px;}
.card{background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 20px rgba(15,23,42,.09);}
.hdr{background:linear-gradient(135deg,#0f172a 0%,#1e3a5f 60%,#0369a1 100%);padding:36px 32px;text-align:center;}
.hdr-icon{font-size:2.2rem;display:block;margin-bottom:10px;}
.hdr-brand{font-size:1.3rem;font-weight:700;color:#fff;letter-spacing:-.3px;}
.hdr-sub{font-size:0.75rem;color:rgba(255,255,255,.55);margin-top:4px;}
.body{padding:32px;}
.greeting{font-size:1.05rem;font-weight:600;color:#0f172a;margin-bottom:10px;}
.text{font-size:0.9rem;color:#475569;line-height:1.7;margin-bottom:14px;}
.infobox{background:#f0f9ff;border:1px solid #bae6fd;border-radius:10px;padding:18px;margin:18px 0;}
.inforow{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #e0f2fe;font-size:0.85rem;}
.inforow:last-child{border-bottom:none;}
.infolabel{color:#64748b;}
.infoval{color:#0f172a;font-weight:600;}
.btn{display:inline-block;padding:12px 28px;background:linear-gradient(135deg,#0ea5e9,#0369a1);color:#fff!important;text-decoration:none;border-radius:10px;font-weight:700;font-size:0.9rem;margin:16px 0;}
.divider{height:1px;background:#f1f5f9;margin:20px 0;}
.alert{background:#fffbeb;border:1px solid #fde68a;border-left:4px solid #f59e0b;border-radius:8px;padding:12px 14px;margin:14px 0;font-size:0.85rem;color:#92400e;}
.success{background:#ecfdf5;border:1px solid #a7f3d0;border-left:4px solid #10b981;border-radius:8px;padding:12px 14px;margin:14px 0;font-size:0.85rem;color:#065f46;}
.badge{display:inline-block;padding:3px 10px;border-radius:20px;font-size:0.75rem;font-weight:700;}
.badge-active{background:#ecfdf5;color:#059669;}
.badge-pending{background:#fffbeb;color:#d97706;}
.badge-progress{background:#e0f2fe;color:#0369a1;}
.ftr{background:#f8fafc;padding:20px 32px;text-align:center;border-top:1px solid #f1f5f9;}
.ftr-brand{font-size:0.82rem;font-weight:600;color:#64748b;margin-bottom:6px;}
.ftr-text{font-size:0.75rem;color:#94a3b8;line-height:1.6;}
.sky{color:#0ea5e9;font-weight:600;}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="hdr">
      <span class="hdr-icon">⚡</span>
      <div class="hdr-brand">WebPoint POS</div>
      <div class="hdr-sub">webpoint.lk</div>
    </div>
    <div class="body">${content}</div>
    <div class="ftr">
      <div class="ftr-brand">WebPoint POS — webpoint.lk</div>
      <div class="ftr-text">
        Questions? Contact us at <span class="sky">support@webpoint.lk</span><br/>
        © ${new Date().getFullYear()} WebPoint POS. All rights reserved.
      </div>
    </div>
  </div>
</div>
</body>
</html>`;

const getName = (user) => user.userType === 'personal'
  ? `${user.personalDetails?.firstName || ''} ${user.personalDetails?.lastName || ''}`.trim() || 'User'
  : user.businessDetails?.companyName || 'Business';

module.exports = {
  welcome(user) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">Welcome to WebPoint POS, ${name}!</p>
      <p class="text">Your account has been created successfully. You can now log in and explore all services.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">Email</span><span class="infoval">${user.email}</span></div>
        <div class="inforow"><span class="infolabel">Account Type</span><span class="infoval">${user.userType === 'personal' ? 'Personal' : 'Business'}</span></div>
        <div class="inforow"><span class="infolabel">Status</span><span class="infoval"><span class="badge badge-active">Active</span></span></div>
      </div>
      <div class="divider"></div>
      <p class="text" style="font-size:0.82rem;color:#94a3b8;">Need help? <span class="sky">support@webpoint.lk</span></p>
    `, 'Welcome to WebPoint POS');
    return { subject: 'Welcome to WebPoint POS! 🎉', html };
  },

  passwordReset(user, resetUrl) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">Password Reset Request</p>
      <p class="text">Hi <strong>${name}</strong>, click below to reset your password. This link expires in <strong>10 minutes</strong>.</p>
      <div style="text-align:center;"><a href="${resetUrl}" class="btn">Reset My Password</a></div>
      <div class="alert">⚠️ If you did not request this, please ignore this email.</div>
      <p class="text" style="font-size:0.8rem;color:#94a3b8;">Or paste this link: ${resetUrl}</p>
    `, 'Password Reset');
    return { subject: 'Password Reset — WebPoint POS', html };
  },

  packageAssigned(user, pkg) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">New Package Assigned 📦</p>
      <p class="text">Hi <strong>${name}</strong>, a new service package has been assigned to your account.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">Package</span><span class="infoval">${pkg.title}</span></div>
        <div class="inforow"><span class="infolabel">Status</span><span class="infoval"><span class="badge badge-pending">Pending</span></span></div>
        <div class="inforow"><span class="infolabel">Price</span><span class="infoval">${pkg.price?.currency || 'LKR'} ${(pkg.price?.amount || 0).toLocaleString()}</span></div>
        ${pkg.startDate ? `<div class="inforow"><span class="infolabel">Start Date</span><span class="infoval">${new Date(pkg.startDate).toLocaleDateString()}</span></div>` : ''}
      </div>
      <p class="text">Log in to your dashboard to view details and track progress.</p>
    `, 'Package Assigned');
    return { subject: `New Package: ${pkg.title} — WebPoint POS`, html };
  },

  packageUpdated(user, pkg, note) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">Package Update 📋</p>
      <p class="text">Hi <strong>${name}</strong>, your service package has been updated.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">Package</span><span class="infoval">${pkg.title}</span></div>
        <div class="inforow"><span class="infolabel">Status</span><span class="infoval"><span class="badge badge-progress">${pkg.status}</span></span></div>
        <div class="inforow"><span class="infolabel">Progress</span><span class="infoval">${pkg.progress}%</span></div>
      </div>
      ${note ? `<div class="success">✓ ${note}</div>` : ''}
      <p class="text">Log in to your dashboard to see the full details.</p>
    `, 'Package Updated');
    return { subject: `Package Update: ${pkg.title} — WebPoint POS`, html };
  },

  invoiceCreated(user, invoice, pkg) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">New Invoice 💳</p>
      <p class="text">Hi <strong>${name}</strong>, a new invoice has been generated for your account.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">Invoice No.</span><span class="infoval">${invoice.invoiceNo}</span></div>
        <div class="inforow"><span class="infolabel">Package</span><span class="infoval">${pkg.title}</span></div>
        <div class="inforow"><span class="infolabel">Amount</span><span class="infoval" style="color:#0ea5e9;font-size:1rem;">LKR ${invoice.amount.toLocaleString()}</span></div>
        <div class="inforow"><span class="infolabel">Due Date</span><span class="infoval">${invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : 'N/A'}</span></div>
      </div>
      <p class="text"><strong>Pay by bank transfer</strong></p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">Bank</span><span class="infoval">${esc(bank.bank)}</span></div>
        <div class="inforow"><span class="infolabel">Account Name</span><span class="infoval">${esc(bank.accountName)}</span></div>
        <div class="inforow"><span class="infolabel">Account Number</span><span class="infoval">${esc(bank.accountNumber)}</span></div>
        <div class="inforow"><span class="infolabel">Reference</span><span class="infoval">${invoice.invoiceNo}</span></div>
      </div>
      <p class="text">After the transfer, open Payments in your dashboard and send us the reference or a photo of the slip. We confirm it as soon as the money arrives.</p>
      <div style="text-align:center;"><a href="${payLink(user)}" class="btn">View invoice &amp; send slip</a></div>
    `, 'New Invoice');
    return { subject: `Invoice ${invoice.invoiceNo} — WebPoint POS`, html };
  },

  paymentConfirmed(user, invoice, pkg) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">Payment Confirmed ✅</p>
      <p class="text">Hi <strong>${name}</strong>, your payment has been received and confirmed.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">Invoice</span><span class="infoval">${invoice.invoiceNo}</span></div>
        <div class="inforow"><span class="infolabel">Package</span><span class="infoval">${pkg.title}</span></div>
        <div class="inforow"><span class="infolabel">Amount</span><span class="infoval" style="color:#059669;">LKR ${invoice.amount.toLocaleString()}</span></div>
        <div class="inforow"><span class="infolabel">Transaction ID</span><span class="infoval">${invoice.transactionId || 'N/A'}</span></div>
        <div class="inforow"><span class="infolabel">Date</span><span class="infoval">${new Date().toLocaleDateString()}</span></div>
      </div>
      <div class="success">✓ Payment processed successfully. Thank you!</div>
    `, 'Payment Confirmed');
    return { subject: `Payment Confirmed — ${invoice.invoiceNo} — WebPoint POS`, html };
  },

  paymentSubmitted(client, invoice, pkg) {
    const html = base(`
      <p class="greeting">Client sent a payment 🏦</p>
      <p class="text"><strong>${esc(getName(client))}</strong> says they paid this invoice by bank transfer. Please check the account, then confirm it in the dashboard.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">Invoice</span><span class="infoval">${invoice.invoiceNo}</span></div>
        <div class="inforow"><span class="infolabel">Project</span><span class="infoval">${esc(pkg.title)}</span></div>
        <div class="inforow"><span class="infolabel">Amount</span><span class="infoval">LKR ${invoice.amount.toLocaleString()}</span></div>
        <div class="inforow"><span class="infolabel">Reference</span><span class="infoval">${esc(invoice.transactionId) || 'See the attached slip'}</span></div>
      </div>
    `, 'Payment to check');
    return { subject: `Payment to check — ${invoice.invoiceNo} — WebPoint POS`, html };
  },

  paymentRejected(user, invoice, pkg) {
    const html = base(`
      <p class="greeting">We could not confirm your payment</p>
      <p class="text">Hi <strong>${esc(getName(user))}</strong>, we checked your payment for <strong>${invoice.invoiceNo}</strong> (${esc(pkg.title)}) and need your help.</p>
      <div class="alert">${esc(invoice.rejectReason)}</div>
      <p class="text">Please send the correct reference or slip from Payments in your dashboard, or message us if you have questions.</p>
      <div style="text-align:center;"><a href="${payLink(user)}" class="btn">Open the invoice</a></div>
    `, 'Payment needs attention');
    return { subject: `Please check your payment — ${invoice.invoiceNo} — WebPoint POS`, html };
  },

  agreementReady(user, agreement, pkg) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">Agreement Ready for Review 📋</p>
      <p class="text">Hi <strong>${name}</strong>, a new agreement has been prepared for your review.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">Agreement</span><span class="infoval">${agreement.title}</span></div>
        <div class="inforow"><span class="infolabel">Package</span><span class="infoval">${pkg.title}</span></div>
        <div class="inforow"><span class="infolabel">Status</span><span class="infoval"><span class="badge badge-pending">Pending Your Action</span></span></div>
      </div>
      <p class="text">Please log in to your dashboard to review, confirm or reject this agreement and provide your signature.</p>
    `, 'Agreement Ready');
    return { subject: `Agreement Ready: ${agreement.title} — WebPoint POS`, html };
  },

  agreementSigned(adminEmail, user, agreement, pkg) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">Agreement Signed by User</p>
      <p class="text"><strong>${name}</strong> has signed the agreement.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">User</span><span class="infoval">${user.email}</span></div>
        <div class="inforow"><span class="infolabel">Agreement</span><span class="infoval">${agreement.title}</span></div>
        <div class="inforow"><span class="infolabel">Package</span><span class="infoval">${pkg.title}</span></div>
        <div class="inforow"><span class="infolabel">Signed At</span><span class="infoval">${new Date().toLocaleString()}</span></div>
      </div>
      <div class="success">✓ Login to the admin panel to view the signature.</div>
    `, 'Agreement Signed');
    return { subject: `Agreement Signed: ${agreement.title} — WebPoint POS`, html };
  },

  agreementRejected(adminEmail, user, agreement, reason) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">Agreement Rejected</p>
      <p class="text"><strong>${name}</strong> has rejected the agreement.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">User</span><span class="infoval">${user.email}</span></div>
        <div class="inforow"><span class="infolabel">Agreement</span><span class="infoval">${agreement.title}</span></div>
        <div class="inforow"><span class="infolabel">Reason</span><span class="infoval">${reason || 'No reason provided'}</span></div>
      </div>
    `, 'Agreement Rejected');
    return { subject: `Agreement Rejected: ${agreement.title} — WebPoint POS`, html };
  },

  newMessageNotification(recipient, senderLabel) {
    const name = getName(recipient);
    const html = base(`
      <p class="greeting">New Message 💬</p>
      <p class="text">Hi <strong>${name}</strong>, you have a new message from <strong>${senderLabel}</strong>.</p>
      <p class="text">Log in to your dashboard to read and reply.</p>
    `, 'New Message');
    return { subject: `New Message from ${senderLabel} — WebPoint POS`, html };
  },

  accountStatusChanged(user, isActive) {
    const name = getName(user);
    const html = base(`
      <p class="greeting">Account Status Update</p>
      <p class="text">Hi <strong>${name}</strong>, your account status has changed.</p>
      <div class="infobox">
        <div class="inforow"><span class="infolabel">Email</span><span class="infoval">${user.email}</span></div>
        <div class="inforow"><span class="infolabel">Status</span><span class="infoval">${isActive ? '<span class="badge badge-active">Active</span>' : '<span class="badge" style="background:#fee2e2;color:#dc2626;">Deactivated</span>'}</span></div>
      </div>
      ${isActive ? '<div class="success">✓ Your account is now active.</div>' : '<div class="alert">⚠️ Your account has been deactivated. Contact support@webpoint.lk</div>'}
    `, 'Account Status');
    return { subject: 'Account Status Updated — WebPoint Lanka PVT.Ltd', html };
  }
};