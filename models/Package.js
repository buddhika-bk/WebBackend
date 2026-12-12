const mongoose = require('mongoose');

const invoiceSchema = new mongoose.Schema({
  invoiceNo:     { type: String, required: true },
  description:   { type: String },
  amount:        { type: Number, required: true },
  dueDate:       { type: Date },
  // pending → submitted (client sent transfer details) → paid, or back to pending with a reason
  status:        { type: String, enum: ['pending','submitted','paid','overdue'], default: 'pending' },
  paidDate:      Date,    // when the team confirmed the money arrived
  transactionId: String,  // transfer reference given by the client
  paidOn:        Date,    // transfer date given by the client
  payNote:       String,
  submittedAt:   Date,
  slip:          { type: new mongoose.Schema({ name: String, stored: String, size: Number, mime: String, kind: String }, { _id: false }) },
  rejectedAt:    Date,
  rejectReason:  String,
  confirmedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  paymentMethod: { type: String, default: 'bank_transfer' }
}, { timestamps: true });

const agreementSchema = new mongoose.Schema({
  title:          { type: String, required: true },
  description:    { type: String },
  terms:          [String],
  status:         { type: String, enum: ['pending','confirmed','rejected'], default: 'pending' },
  fileUrl:        String,
  fileName:       String,
  signatureType:  { type: String, enum: ['digital','image',null], default: null },
  signatureData:  String,
  signedAt:       Date,
  confirmedAt:    Date,
  rejectedAt:     Date,
  rejectionReason: String,
  expiryDate:     Date
}, { timestamps: true });

const taskSchema = new mongoose.Schema({
  name:      { type: String, required: true },
  completed: { type: Number, default: 0, min: 0, max: 100 },
  status:    { type: String, enum: ['pending','in-progress','completed'], default: 'pending' }
});

const progressNoteSchema = new mongoose.Schema({
  note:      String,
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedAt: { type: Date, default: Date.now }
});

const holdInfoSchema = new mongoose.Schema({
  isOnHold:           { type: Boolean, default: false },
  reason:             String,
  holdDate:           Date,
  expectedResumeDate: Date,
  priority:           { type: String, enum: ['high','medium','low'], default: 'medium' },
  status:             { type: String, enum: ['on-hold','pending-approval','client-review','resumed'], default: 'on-hold' },
  adminNotes:         String
});

// Project team. Staff only see a project when they are an active member (admins see all).
const memberSchema = new mongoose.Schema({
  user:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role:     { type: String, enum: ['pm', 'developer', 'supervisor', 'designer'], required: true },
  active:   { type: Boolean, default: true },
  addedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  addedAt:  { type: Date, default: Date.now },
  removedBy:{ type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  removedAt: Date
});

const packageSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  title:       { type: String, required: true, trim: true },
  description: { type: String, trim: true },
  category: {
    type: String,
    enum: ['pos','website','software','marketing','financial','design','cloud','consulting','other'],
    default: 'other'
  },
  status: {
    type: String,
    enum: ['pending','active','in-progress','completed','expired','cancelled'],
    default: 'pending'
  },
  price: {
    amount:       { type: Number, required: true },
    currency:     { type: String, default: 'LKR' },
    billingCycle: { type: String, enum: ['one-time','monthly','annual'], default: 'one-time' }
  },
  features:       [String],
  startDate:      Date,
  expiryDate:     Date,
  progress:       { type: Number, min: 0, max: 100, default: 0 },
  progressNotes:  [progressNoteSchema],
  recentUpdates:  [String],
  tasks:          [taskSchema],
  invoices:       [invoiceSchema],
  agreements:     [agreementSchema],
  holdInfo:       { type: holdInfoSchema, default: () => ({}) },
  members:        [memberSchema],
  adminNotes:     String,
  // For progress page — project-level info
  projectTitle:   String,
  clientName:     String,
  deadline:       Date
}, { timestamps: true });

packageSchema.index({ 'members.user': 1 });

module.exports = mongoose.model('Package', packageSchema);