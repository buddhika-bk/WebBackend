const mongoose = require('mongoose');
const { Schema, model } = mongoose;

// Tango Product is a separate business. Its people, stock and money never mix with WebPoint's own collections.
const opts = { timestamps: true, versionKey: false };
const text = (max = 200) => ({ type: String, trim: true, maxlength: max, default: '' });
const ref = (to) => ({ type: Schema.Types.ObjectId, ref: to });
const once = { type: String, unique: true, sparse: true }; // the same form sent twice is saved once

const Person = model('TangoPerson', new Schema({
  role: { type: String, enum: ['investor', 'employee'], required: true }, name: { type: String, required: true, maxlength: 80 },
  username: { type: String, required: true, unique: true, lowercase: true }, password: { type: String, required: true, select: false },
  phone: text(30), note: text(300), active: { type: Boolean, default: true }, session: { type: Number, default: 1 }, // changing the password signs out old logins
}, opts));

const Product = model('TangoProduct', new Schema({ name: { type: String, required: true, maxlength: 80 }, nameSi: text(80), active: { type: Boolean, default: true } }, opts));
const Item = model('TangoItem', new Schema({ // one size of a product
  product: { ...ref('TangoProduct'), required: true, index: true }, kind: { type: String, enum: ['packet', 'loose'], required: true }, grams: { type: Number, default: 0 },
  price: { type: Number, required: true }, cost: { type: Number, required: true }, // for one packet, or for one kilo when loose
  stock: { type: Number, default: 0 }, low: { type: Number, default: 0 }, active: { type: Boolean, default: true }, // packets, or grams when loose
}, opts));
const Move = model('TangoStockMove', new Schema({
  item: { ...ref('TangoItem'), required: true, index: true }, units: { type: Number, required: true }, reason: { type: String, required: true }, cost: Number,
  day: { type: String, required: true, index: true }, note: text(200), by: text(80), sale: ref('TangoSale'), requestId: once,
}, opts));

const Shop = model('TangoShop', new Schema({ name: { type: String, required: true, maxlength: 100 }, owner: text(80), phone: text(30), area: text(80), address: text(200), active: { type: Boolean, default: true }, addedBy: ref('TangoPerson') }, opts));
const Vehicle = model('TangoVehicle', new Schema({ number: { type: String, required: true, maxlength: 30 }, about: text(80), active: { type: Boolean, default: true } }, opts));
const Route = model('TangoRoute', new Schema({
  name: { type: String, required: true, maxlength: 80 }, area: text(120), days: [Number], everyWeeks: { type: Number, default: 1 }, startDay: String,
  shops: [ref('TangoShop')], employees: [ref('TangoPerson')], vehicle: ref('TangoVehicle'), active: { type: Boolean, default: true },
}, opts));

const Sale = model('TangoSale', new Schema({
  requestId: once, shop: { ...ref('TangoShop'), required: true, index: true }, route: ref('TangoRoute'), day: { type: String, required: true, index: true },
  lines: [{ _id: false, item: ref('TangoItem'), name: String, size: String, kind: String, grams: Number, units: Number, price: Number, cost: Number, total: Number }],
  total: Number, cash: Number, credit: Number, employee: ref('TangoPerson'), by: text(80), state: { type: String, enum: ['saving', 'ok', 'cancelled'], default: 'saving' }, cancelledBy: text(80),
}, opts));
const Payment = model('TangoPayment', new Schema({ requestId: once, shop: { ...ref('TangoShop'), required: true, index: true }, amount: Number, day: { type: String, index: true }, employee: ref('TangoPerson'), by: text(80), state: { type: String, enum: ['ok', 'cancelled'], default: 'ok' }, cancelledBy: text(80) }, opts));
const Expense = model('TangoExpense', new Schema({ requestId: once, type: String, amount: Number, day: { type: String, index: true }, note: text(200), state: { type: String, enum: ['ok', 'cancelled'], default: 'ok' } }, opts));

const Investment = model('TangoInvestment', new Schema({
  requestId: once, investor: { ...ref('TangoPerson'), required: true, index: true }, amount: Number, rate: Number, startDay: String, note: text(200),
  status: { type: String, enum: ['active', 'returned', 'cancelled'], default: 'active' }, endDay: String,
}, opts));
const Ask = model('TangoInvestRequest', new Schema({ investor: { ...ref('TangoPerson'), required: true, index: true }, amount: Number, note: text(200), status: { type: String, enum: ['waiting', 'accepted', 'declined', 'withdrawn'], default: 'waiting' }, answer: text(200) }, opts));
const Payout = model('TangoPayout', new Schema({ requestId: once, investor: { ...ref('TangoPerson'), required: true, index: true }, amount: Number, day: String, note: text(200), state: { type: String, enum: ['ok', 'cancelled'], default: 'ok' } }, opts));

module.exports = { Person, Product, Item, Move, Shop, Vehicle, Route, Sale, Payment, Expense, Investment, Ask, Payout };
