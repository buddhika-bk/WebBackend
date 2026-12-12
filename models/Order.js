const mongoose = require('mongoose');

const addressSchema = new mongoose.Schema(
  {
    street: String,
    city: String,
    country: { type: String, default: 'Sri Lanka' },
  },
  { _id: false }
);

const historySchema = new mongoose.Schema(
  {
    status: String,
    note: String,
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

/**
 * A customer's order for a WebPoint system.
 * Lifecycle: trial-requested → trial (14 days, started by admin) → active (paid) | cancelled
 * A trial whose end date has passed is reported as "trial-expired" (see virtual displayStatus).
 */
const orderSchema = new mongoose.Schema(
  {
    orderNo: { type: String, unique: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    product: {
      key: { type: String, required: true },
      name: { type: String, required: true },
    },
    plan: {
      name: { type: String, required: true },
      billingCycle: { type: String, enum: ['monthly', 'annual'], default: 'monthly' },
      amount: { type: Number, required: true },
      currency: { type: String, default: 'LKR' },
    },

    // snapshot of who ordered and for which business (collected at checkout)
    contact: {
      name: { type: String, trim: true, required: true },
      email: { type: String, trim: true, lowercase: true, required: true },
      phone: { type: String, trim: true, required: true },
    },
    business: {
      companyName: { type: String, trim: true, required: true },
      industry: { type: String, trim: true },
      registrationNumber: { type: String, trim: true },
      businessPhone: { type: String, trim: true },
      website: { type: String, trim: true },
      outlets: { type: Number, min: 1, default: 1 },
      staffCount: { type: Number, min: 1 },
      address: { type: addressSchema, default: () => ({}) },
    },
    notes: { type: String, trim: true, maxlength: 1000 },

    status: {
      type: String,
      enum: ['trial-requested', 'trial', 'active', 'cancelled'],
      default: 'trial-requested',
      index: true,
    },
    trial: {
      days: { type: Number, default: 14 },
      startedAt: Date,
      endsAt: Date,
    },
    // how the customer reaches their system (filled in by admin when the trial starts)
    access: {
      url: { type: String, trim: true },
      username: { type: String, trim: true },
      note: { type: String, trim: true, maxlength: 1000 },
    },
    activatedAt: Date,
    // customer-requested plan change on a paid subscription, waiting for WebPoint to apply it
    pendingChange: {
      planName: String,
      billingCycle: { type: String, enum: ['monthly', 'annual'] },
      amount: Number,
      requestedAt: Date,
    },
    cancelledAt: Date,
    cancelReason: String,
    adminNotes: { type: String, maxlength: 2000 },
    history: [historySchema],
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

orderSchema.virtual('displayStatus').get(function displayStatus() {
  if (this.status === 'trial' && this.trial?.endsAt && this.trial.endsAt.getTime() < Date.now()) return 'trial-expired';
  return this.status;
});

orderSchema.virtual('trialDaysLeft').get(function trialDaysLeft() {
  if (this.status !== 'trial' || !this.trial?.endsAt) return null;
  return Math.max(0, Math.ceil((this.trial.endsAt.getTime() - Date.now()) / 86400000));
});

// Billing period of a paid subscription: starts at activation and rolls over every month / year.
function periodBounds(order) {
  if (order.status !== 'active' || !order.activatedAt) return null;
  const step = order.plan?.billingCycle === 'annual' ? 12 : 1;
  const start = new Date(order.activatedAt);
  const now = Date.now();
  let end = new Date(start);
  end.setMonth(end.getMonth() + step);
  while (end.getTime() <= now) {
    start.setTime(end.getTime());
    end = new Date(start);
    end.setMonth(end.getMonth() + step);
  }
  return { start, end };
}
orderSchema.virtual('periodStart').get(function periodStart() { return periodBounds(this)?.start || null; });
orderSchema.virtual('renewsAt').get(function renewsAt() { return periodBounds(this)?.end || null; });

// Human-friendly sequential order number, e.g. WP-260011
orderSchema.pre('validate', async function assignOrderNo() {
  if (this.orderNo) return;
  const yy = String(new Date().getFullYear()).slice(-2);
  const count = await this.constructor.countDocuments();
  this.orderNo = `WP-${yy}${String(count + 1).padStart(4, '0')}`;
  // guard against a rare collision (e.g. after deletions)
  while (await this.constructor.exists({ orderNo: this.orderNo })) {
    this.orderNo = `WP-${yy}${String(Math.floor(Math.random() * 9000) + 1000)}${Math.floor(Math.random() * 10)}`;
  }
});

module.exports = mongoose.model('Order', orderSchema);
