const express = require('express');

const router = express.Router();

/**
 * GET /api/session
 * Devuelve el rol activo, catálogos de usuarios/técnicos y el perfil resuelto.
 */
router.get('/', (req, res) => {
  const { role, activeTechnicianId, defaultUser, admin, technicians } = req.sessionContext;

  let profile = defaultUser;
  if (role === 'admin') {
    profile = admin;
  } else if (role === 'technician') {
    profile = technicians[activeTechnicianId] || Object.values(technicians)[0] || defaultUser;
  }

  return res.status(200).json({
    role,
    activeTechnicianId,
    defaultUser,
    admin,
    technicians,
    profile
  });
});

module.exports = router;