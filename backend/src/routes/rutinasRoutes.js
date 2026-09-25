const express = require("express");
const router = express.Router();
const RutinaController = require("../controllers/RutinaController");



router.get("/", RutinaController.getAll.bind(RutinaController));
router.get("/:id", RutinaController.getById.bind(RutinaController));
router.post("/", RutinaController.create.bind(RutinaController));
router.put("/:id", RutinaController.update.bind(RutinaController));
router.delete("/:id", RutinaController.delete.bind(RutinaController));

module.exports = router;
