const express = require("express");
const auth = require("../../middlewares/auth");
const validate = require("../../middlewares/validate");
const holdValidation = require("../../validations/hold.validation");
const holdController = require("../../controllers/hold.controller");

const router = express.Router();

router.post("/", auth("customer"), validate(holdValidation.createHold), holdController.createHold);

module.exports = router;
