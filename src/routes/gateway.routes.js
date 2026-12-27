const express = require("express");
const validate = require("../middlewares/validate");
const gatewayValidation = require("../validations/gateway.validation");
const gatewayController = require("../controllers/gateway.controller");

const router = express.Router();

router.get("/pay/:paymentRef", gatewayController.showPage);
router.post("/pay/:paymentRef", validate(gatewayValidation.pay), gatewayController.pay);

module.exports = router;
