const mongoose = require('mongoose');

// Website traffic. No name, email or IP address is stored: "visitor" is a random id kept in the person's own browser.
// Records are removed by themselves after 400 days, so a year can be compared with the year before it.
const KEEP = 400 * 24 * 60 * 60;
const str = { type: String, maxlength: 160 };

// One visit: pages opened with no break longer than 30 minutes
const visitSchema = new mongoose.Schema({
  _id: String,
  visitor: { type: String, required: true, index: true },
  day: { type: String, required: true, index: true }, // Sri Lanka day the visit started
  startedAt: { type: Date, required: true, index: { expires: KEEP } },
  lastAt: { type: Date, index: true },
  firstTime: Boolean,
  source: str, channel: str, site: str, campaign: str,
  country: str, device: str, browser: str, os: str,
  landing: str, exit: str,
  paths: { type: [String], index: true },
  views: { type: Number, default: 0 },
}, { versionKey: false });

// One opened page. source, country and device are copied from the visit so every report can be filtered the same way.
const viewSchema = new mongoose.Schema({
  _id: String,
  visit: { type: String, required: true, index: true },
  visitor: { type: String, required: true },
  at: { type: Date, required: true, index: { expires: KEEP } },
  day: { type: String, required: true },
  hour: Number,
  path: { type: String, required: true },
  prev: str, // page before it in the same visit
  seconds: { type: Number, default: 0 },
  source: str, country: str, device: str,
}, { versionKey: false });
viewSchema.index({ day: 1, path: 1 });

module.exports = { Visit: mongoose.model('TrafficVisit', visitSchema), PageView: mongoose.model('TrafficView', viewSchema) };
