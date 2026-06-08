const nodemailer = require('nodemailer');

const sendEmail = async ({ email, subject, html }) => {
  if (!process.env.SMTP_EMAIL || process.env.SMTP_EMAIL === 'your_email_here') {
    console.log(`[EMAIL SKIP] To: ${email} | Subject: ${subject}`);
    return true;
  }
  try {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '465'),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_EMAIL,
        pass: process.env.SMTP_PASSWORD
      },
      tls: { rejectUnauthorized: false }
    });
    const info = await transporter.sendMail({
      from: `"${process.env.FROM_NAME || 'WebPoint POS'}" <${process.env.FROM_EMAIL || process.env.SMTP_EMAIL}>`,
      to: email,
      subject,
      html
    });
    console.log(`[EMAIL SENT] ${info.messageId} → ${email}`);
    return true;
  } catch (err) {
    console.error(`[EMAIL FAIL] ${err.message}`);
    return false;
  }
};

module.exports = sendEmail;