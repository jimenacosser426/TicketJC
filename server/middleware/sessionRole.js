const { readJson } = require('../services/jsonStore');

const ALLOWED_ROLES = new Set(['user', 'technician', 'admin']);

const DEFAULT_USERS_DATA = {
  defaultSession: {
    role: 'user',
    activeTechnicianId: 'tech-ana'
  },
  defaultUser: {
    id: 'user-javier',
    name: 'Javier Castro',
    department: 'Operaciones y Sistemas',
    email: 'javier.castro@empresa.com',
    avatar: 'assets/avatar-usuario.jpg',
    preferences: {
      notifyReplies: true,
      notifyStatus: true
    }
  },
  admin: {
    id: 'admin-direccion',
    name: 'Dirección TI',
    department: 'Dirección y Administración TI',
    email: 'admin.ti@empresa.com',
    avatar: 'assets/avatar-admin.jpg',
    preferences: {
      notifyReplies: true,
      notifyStatus: true
    }
  },
  technicians: {}
};

async function resolveSessionRole(req, _res, next) {
  try {
    const usersData = await readJson('users.json', DEFAULT_USERS_DATA);
    const technicians = usersData.technicians || {};
    const validTechIds = new Set(Object.keys(technicians));

    const defaultRole = ALLOWED_ROLES.has(usersData.defaultSession?.role)
      ? usersData.defaultSession.role
      : 'user';

    const defaultTechId = validTechIds.has(usersData.defaultSession?.activeTechnicianId)
      ? usersData.defaultSession.activeTechnicianId
      : Object.keys(technicians)[0] || 'tech-ana';

    const headerRole = String(req.headers['x-ticketjc-role'] || '')
      .trim()
      .toLowerCase();
    const headerTechId = String(req.headers['x-tech-id'] || '').trim();

    const role = ALLOWED_ROLES.has(headerRole) ? headerRole : defaultRole;
    const activeTechnicianId = validTechIds.has(headerTechId) ? headerTechId : defaultTechId;

    req.sessionContext = {
      role,
      activeTechnicianId,
      defaultUser: usersData.defaultUser || DEFAULT_USERS_DATA.defaultUser,
      admin: usersData.admin || DEFAULT_USERS_DATA.admin,
      technicians
    };

    next();
  } catch (err) {
    next(err);
  }
}

module.exports = resolveSessionRole;