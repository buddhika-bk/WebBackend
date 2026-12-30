const jwt = require('jsonwebtoken');
const { Person } = require('../models/Tango');

// Tango investors and employees have their own accounts and tokens. A Tango token opens nothing in WebPoint
// (it has no WebPoint user id) and a WebPoint token opens nothing here except the admin part.
exports.signTango = (p) => jwt.sign({ tango: String(p._id), v: p.session }, process.env.JWT_SECRET, { expiresIn: '7d' });
exports.tangoOnly = (role) => async (req, res, next) => {
  const no = () => res.status(401).json({ success: false, code: 'login', message: 'Please log in.' });
  try {
    const d = jwt.verify(String(req.headers.authorization || '').replace(/^Bearer /, ''), process.env.JWT_SECRET);
    const p = typeof d.tango === 'string' && await Person.findById(d.tango);
    if (!p || !p.active || p.session !== d.v || p.role !== role) return no();
    req.person = p; return next();
  } catch { return no(); }
};
