const express = require("express");
const router = express.Router();
const { getOverview, getShopOverview } = require("../controllers/analyticsController");
const { authenticateUser, authorizeRoles } = require("../middleware/auth");
const { ROLES, ADMIN_ROLES } = require("../utils/roles");

router.get("/overview", authenticateUser, authorizeRoles([ROLES.SUPER_ADMIN]), getOverview);
router.get("/shop", authenticateUser, authorizeRoles(ADMIN_ROLES), getShopOverview);

module.exports = router;
