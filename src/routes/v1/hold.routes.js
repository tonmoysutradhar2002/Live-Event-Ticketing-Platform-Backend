const express = require("express");
const auth = require("../../middlewares/auth");
const { holdLimiter } = require("../../middlewares/rateLimiter");
const validate = require("../../middlewares/validate");
const holdValidation = require("../../validations/hold.validation");
const holdController = require("../../controllers/hold.controller");

const router = express.Router();

router.post("/", auth("customer"), holdLimiter, validate(holdValidation.createHold), holdController.createHold);

module.exports = router;
