const express = require('express');
const { protect, authorize } = require('../middleware/authMiddleware');
const { tangoOnly } = require('../middleware/tangoAuth');
const c = require('../Controller/tangoController');
const { notes } = require('./privateMoneyRoutes');

const router = express.Router(); const { wrap } = c;
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.post('/login', wrap(c.login));

const work = express.Router(); work.use(tangoOnly('employee'));
work.get('/', wrap(c.work)); work.post('/shops', wrap(c.workShop)); work.post('/sales', wrap(c.workSale)); work.post('/sales/:id/cancel', wrap(c.workCancel)); work.post('/payments', wrap(c.workPayment)); work.post('/password', wrap(c.changePassword));
router.use('/work', work);

const investor = express.Router(); investor.use(tangoOnly('investor'));
investor.get('/', wrap(c.investor)); investor.post('/requests', wrap(c.ask)); investor.post('/requests/:id/cancel', wrap(c.unask)); investor.post('/password', wrap(c.changePassword));
// Cashvero, free for investors: the same private notes as on WebPoint, kept under the investor's own id
investor.use('/my-money', (req, res, next) => { req.user = { _id: req.person._id }; next(); }, notes);
router.use('/investor', investor);

// WebPoint admin only. Other WebPoint staff are refused whatever their role allows.
const admin = express.Router(); admin.use(protect, authorize('admin'));
admin.get('/basics', wrap(c.basics)); admin.get('/report', wrap(c.report)); admin.get('/people', wrap(c.people)); admin.get('/moves', wrap(c.moves)); admin.get('/sales', wrap(c.sales)); admin.get('/expenses', wrap(c.expenses)); admin.get('/investors', wrap(c.investors));
for (const [path, save] of [['people', c.savePerson], ['products', c.saveProduct], ['items', c.saveItem], ['shops', c.saveShop], ['vehicles', c.saveVehicle], ['routes', c.saveRoute]]) { admin.post(`/${path}`, wrap(save)); admin.put(`/${path}/:id`, wrap(save)); }
admin.post('/stock', wrap(c.stock)); admin.post('/sales', wrap(c.addSale)); admin.post('/sales/:id/cancel', wrap(c.cancelSale)); admin.post('/payments', wrap(c.addPayment)); admin.post('/payments/:id/cancel', wrap(c.cancelPayment));
admin.post('/expenses', wrap(c.addExpense)); admin.post('/expenses/:id/cancel', wrap(c.cancelExpense));
admin.post('/investments', wrap(c.addInvestment)); admin.post('/investments/:id/return', wrap(c.returnInvestment)); admin.post('/investments/:id/cancel', wrap(c.cancelInvestment)); admin.post('/requests/:id/answer', wrap(c.answerAsk)); admin.post('/payouts', wrap(c.addPayout)); admin.post('/payouts/:id/cancel', wrap(c.cancelPayout));
router.use('/admin', admin);

module.exports = router;
