const mongoose = require('mongoose');

// A customer's order for one of our services (web, design, software, mobile).
// It carries its own invoice; an agent contacts the customer to confirm the details.
const STATUSES = ['new', 'contacted', 'confirmed', 'in-progress', 'completed', 'cancelled'];

const serviceOrderSchema = new mongoose.Schema({
  orderNo: { type: String, required: true, unique: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  customerType: { type: String, enum: ['personal', 'business'], required: true },
  contact: {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true, maxlength: 40 },
    company: { type: String, trim: true, maxlength: 160 },
  },
  service: { key: { type: String, required: true }, name: { type: String, required: true } },
  plan: {
    name: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: ['USD', 'LKR'], default: 'USD' },
    features: [String],
  },
  // both currencies, fixed at the exchange rate on the day of the order
  amounts: { lkr: Number, usd: Number },
  fx: { rate: Number, at: Date, source: String },
  notes: { type: String, trim: true, maxlength: 1500 },
  status: { type: String, enum: STATUSES, default: 'new', index: true },
  invoice: {
    number: { type: String, required: true, unique: true },
    issuedAt: { type: Date, default: Date.now },
    total: { type: Number, required: true },
    currency: { type: String, default: 'USD' },
    status: { type: String, enum: ['unpaid', 'paid', 'void'], default: 'unpaid' },
  },
  history: [{
    status: String,
    note: String,
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
  }],
}, { timestamps: true });

serviceOrderSchema.statics.STATUSES = STATUSES;
module.exports = mongoose.model('ServiceOrder', serviceOrderSchema);
