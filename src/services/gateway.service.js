// A small fake payment gateway. It only talks to the rest of the app through the webhook.
const crypto = require("crypto");
const httpStatus = require("http-status");
const config = require("../config/config");
const { Payment } = require("../models");
const { addWebhook } = require("../queues/webhook.queue");
const { sign } = require("../utils/signature");
const ApiError = require("../utils/ApiError");
const clock = require("../utils/clock");

const POISHA_PER_BDT = 100;

const getPayment = async (paymentRef) => {
  const payment = await Payment.findOne({ where: { paymentRef } });
  if (!payment) {
    throw new ApiError(httpStatus.NOT_FOUND, "Payment not found");
  }
  return payment;
};

// action: succeed, fail, twice or late
const pay = async (paymentRef, action) => {
  const payment = await getPayment(paymentRef);
  const body = JSON.stringify({
    event_id: `evt_${crypto.randomUUID()}`,
    type: action === "fail" ? "payment.failed" : "payment.succeeded",
    payment_ref: paymentRef,
    amount: payment.amount / POISHA_PER_BDT,
  });

  await addWebhook(body, action === "late" ? config.gateway.lateSeconds * 1000 : 0);
  if (action === "twice") {
    await addWebhook(body);
  }
  return payment;
};

// Called by the worker. Every try is signed again with a new timestamp. An error makes the queue retry.
const sendWebhook = async (body) => {
  const timestamp = String(Math.floor(clock.now().getTime() / 1000));
  const res = await fetch(config.gateway.webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Timestamp": timestamp,
      "X-Signature": sign(timestamp, body, config.webhookSecret),
    },
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`The webhook was answered with ${res.status}`);
  }
};

module.exports = { getPayment, pay, sendWebhook };
