const express = require('express');
const { getAdminMetrics } = require('../controllers/admin.controller');

const router = express.Router();

router.get('/metrics', getAdminMetrics);

module.exports = router;