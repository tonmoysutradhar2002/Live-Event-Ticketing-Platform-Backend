const config = require("../config/config");
const catchAsync = require("../utils/catchAsync");
const gatewayService = require("../services/gateway.service");

const page = ({ paymentRef, amount }) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Fake payment gateway</title>
  <style>
    body { font-family: sans-serif; max-width: 26rem; margin: 2rem auto; padding: 0 1rem; color: #1a1a1a; }
    button { display: block; width: 100%; padding: 0.9rem; margin: 0.6rem 0; font-size: 1rem; cursor: pointer; }
  </style>
</head>
<body>
  <h1>Fake payment gateway</h1>
  <p>For testing only. No real money is used.</p>
  <p>Amount: <strong>${amount / 100} BDT</strong><br><small>${paymentRef}</small></p>
  <form method="post">
    <button name="action" value="succeed">Succeed</button>
    <button name="action" value="fail">Fail</button>
    <button name="action" value="twice">Succeed, but send the webhook twice</button>
    <button name="action" value="late">Succeed, but send the webhook after ${config.gateway.lateSeconds / 60} minutes</button>
  </form>
</body>
</html>`;

const showPage = catchAsync(async (req, res) => {
  const payment = await gatewayService.getPayment(req.params.paymentRef);
  // The default policy would block the redirect from the form to the web app
  res.set(
    "Content-Security-Policy",
    `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${config.corsOrigin}`
  );
  res.send(page(payment));
});

// The customer goes back to the booking page, which waits for the webhook
const pay = catchAsync(async (req, res) => {
  const payment = await gatewayService.pay(req.params.paymentRef, req.body.action);
  res.redirect(303, `${config.corsOrigin}/bookings/${payment.bookingId}`);
});

module.exports = { showPage, pay };
