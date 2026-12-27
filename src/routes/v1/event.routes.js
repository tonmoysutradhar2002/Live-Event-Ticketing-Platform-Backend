const express = require("express");
const auth = require("../../middlewares/auth");
const validate = require("../../middlewares/validate");
const { eventId } = require("../../validations/event.validation");
const eventController = require("../../controllers/event.controller");

const router = express.Router();

router.get("/", auth("common"), eventController.listEvents);
router.get("/:eventId/seats", auth("common"), validate(eventId), eventController.getSeatMap);

module.exports = router;
