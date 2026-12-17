const express = require('express');
const { readJson } = require('../services/jsonStore');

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

/**
 * POST /api/session/login
 * Valida correo y contraseña contra server/data/users.json para los 3 roles:
 * 'user', 'technician' y 'admin'.
 */
router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body?.email || '')
      .trim()
      .toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({
        error: 'Introduce tu correo corporativo y contraseña.'
      });
    }

    const usersData = await readJson('users.json', {});
    const defaultUser = usersData.defaultUser || req.sessionContext?.defaultUser || null;
    const adminProfile = usersData.admin || req.sessionContext?.admin || null;
    const rawTechs = usersData.technicians || req.sessionContext?.technicians || {};
    const techList = Array.isArray(rawTechs) ? rawTechs : Object.values(rawTechs);

    const accounts = [];

    if (defaultUser) {
      accounts.push({
        role: 'user',
        techId: '',
        password: String(defaultUser.password || '1234'),
        profile: defaultUser
      });
    }

    if (adminProfile) {
      accounts.push({
        role: 'admin',
        techId: '',
        password: String(adminProfile.password || '1234'),
        profile: adminProfile
      });
    }

    techList.forEach((tech) => {
      if (!tech || typeof tech !== 'object') return;
      accounts.push({
        role: 'technician',
        techId: tech.id || '',
        password: String(tech.password || '1234'),
        profile: tech
      });
    });

    const match = accounts.find(
      (acc) => String(acc.profile?.email || '').trim().toLowerCase() === email
    );

    if (!match || match.password !== password) {
      return res.status(401).json({
        error: 'Correo o contraseña incorrectos.'
      });
    }

    const { password: _omittedPassword, ...safeProfile } = match.profile;

    return res.status(200).json({
      role: match.role,
      activeTechnicianId: match.techId || 'tech-ana',
      profile: safeProfile
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;