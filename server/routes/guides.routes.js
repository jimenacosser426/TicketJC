const express = require('express');
const { listGuides } = require('../controllers/guides.controller');

const router = express.Router();

router.get('/', listGuides);

module.exports = router;