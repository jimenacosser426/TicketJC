const { readJson, writeJson } = require('../services/jsonStore');

async function listNotifications(_req, res, next) {
  try {
    const notifications = await readJson('notifications.json', []);
    res.status(200).json({ notifications });
  } catch (err) {
    next(err);
  }
}

async function markAllNotificationsRead(_req, res, next) {
  try {
    const notifications = await readJson('notifications.json', []);
    const updated = notifications.map((item) => ({
      ...item,
      read: true
    }));

    await writeJson('notifications.json', updated);
    res.status(200).json({ notifications: updated });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listNotifications,
  markAllNotificationsRead
};