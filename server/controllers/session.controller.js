/**
 * GET /api/session
 * Devuelve el rol resuelto, el técnico activo, el usuario por defecto y el catálogo de técnicos.
 */
function getSession(req, res, next) {
  try {
    const { role, activeTechnicianId, defaultUser, technicians } = req.sessionContext;
    const activeTechnician = technicians[activeTechnicianId] || null;

    const activeProfile =
      role === 'technician' && activeTechnician
        ? {
            id: activeTechnician.id,
            name: activeTechnician.name,
            department: activeTechnician.department,
            email: activeTechnician.email,
            avatar: activeTechnician.avatar,
            specialties: activeTechnician.specialties || [],
            preferences: defaultUser.preferences || {
              notifyReplies: true,
              notifyStatus: true
            }
          }
        : defaultUser;

    res.status(200).json({
      role,
      activeTechnicianId,
      activeTechnician,
      profile: activeProfile,
      defaultUser,
      technicians
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getSession
};