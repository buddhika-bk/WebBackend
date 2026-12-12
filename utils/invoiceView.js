// How an invoice looks to the outside. "Overdue" is worked out from the due date when it is read,
// and the private file path of a payment slip is never sent to the browser.
const DUE_DAY_END = 18.5 * 36e5; // due dates are stored as midnight UTC; the day ends at 18:30 UTC in Sri Lanka

const statusOf = (inv) => {
  if (inv.status === 'paid' || inv.status === 'submitted') return inv.status;
  // references sent before the "submitted" status existed
  if (inv.transactionId && !inv.rejectedAt) return 'submitted';
  if (inv.dueDate && Date.now() > new Date(inv.dueDate).getTime() + DUE_DAY_END) return 'overdue';
  return inv.status === 'overdue' ? 'overdue' : 'pending';
};

const viewInvoice = (inv, { client = false } = {}) => {
  const o = typeof inv.toObject === 'function' ? inv.toObject() : { ...inv };
  o.status = statusOf(o);
  o.slip = o.slip?.stored ? { name: o.slip.name, size: o.slip.size, kind: o.slip.kind } : undefined;
  if (client) delete o.confirmedBy;
  return o;
};

module.exports = { statusOf, viewInvoice, DUE_DAY_END };
