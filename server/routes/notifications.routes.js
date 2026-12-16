const express = require('express');
const {
  listNotifications,
  markAllNotificationsRead
} = require('../controllers/notifications.controller');

const router = express.Router();

router.get('/', listNotifications);
router.patch('/read-all', markAllNotificationsRead);

module.exports = router;