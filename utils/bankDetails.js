// The company account customers transfer to. Shown on invoices in the dashboard and in invoice emails.
// Change it here, or set BANK_NAME / BANK_ACCOUNT_NAME / BANK_ACCOUNT_NUMBER in .env.
module.exports = {
  bank:          process.env.BANK_NAME || 'Sampath Bank',
  accountName:   process.env.BANK_ACCOUNT_NAME || 'D P Buddhika Kaveeja',
  accountNumber: process.env.BANK_ACCOUNT_NUMBER || '107752696521',
};
