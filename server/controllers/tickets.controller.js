const { readJson, writeJson } = require('../services/jsonStore');

const VALID_CATEGORIES = new Set(['software', 'hardware', 'accesos', 'red', 'otros']);
const VALID_PRIORITIES = new Set(['alta', 'media', 'baja']);
const VALID_STATUSES = new Set(['open', 'in-progress', 'waiting', 'resolved']);
const VALID_QUEUES = new Set(['unassigned', 'mine', 'all', 'resolved']);
const VALID_CSAT_RESOLVED = new Set(['yes', 'partial', 'no']);

const STATUS_LABELS = {
  open: 'Abierto',
  'in-progress': 'En curso',
  waiting: 'Esperando respuesta',
  resolved: 'Resuelto'
};

function createHttpError(statusCode, message, details) {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (details) error.details = details;
  return error;
}

function normalizeText(value = '') {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getNowFormatted() {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');

  return {
    year: yyyy,
    iso: `${yyyy}-${mm}-${dd}T${hh}:${min}`,
    fullLabel: `${dd}/${mm}/${yyyy} - ${hh}:${min}`,
    shortTime: `${hh}:${min}`
  };
}

function generateUniqueTicketId(existingTickets, year) {
  const existingIds = new Set(existingTickets.map((t) => t.id));
  let candidate = '';
  do {
    const randomNum = Math.floor(1000 + Math.random() * 9000);
    candidate = `INC-${year}-${randomNum}`;
  } while (existingIds.has(candidate));
  return candidate;
}

function matchesQueue(ticket, queue, activeTechId) {
  if (queue === 'unassigned') {
    return !ticket.assignedTo && ticket.status !== 'resolved';
  }
  if (queue === 'mine') {
    return ticket.assignedTo === activeTechId && ticket.status !== 'resolved';
  }
  if (queue === 'resolved') {
    return ticket.status === 'resolved';
  }
  return true;
}

function isTicketOwnedByUser(ticket, userEmail, userName) {
  const ticketEmail = String(ticket?.requesterEmail || '').trim().toLowerCase();
  const ticketName = String(ticket?.requesterName || '').trim().toLowerCase();
  const cleanEmail = String(userEmail || '').trim().toLowerCase();
  const cleanName = String(userName || '').trim().toLowerCase();

  if (cleanEmail && ticketEmail === cleanEmail) return true;
  if (cleanName && ticketName === cleanName) return true;
  return false;
}

function computeCountsAndKpis(tickets, activeTechId) {
  const kpis = {
    unassigned: tickets.filter((t) => !t.assignedTo && t.status !== 'resolved').length,
    mine: tickets.filter(
      (t) =>
        t.assignedTo === activeTechId &&
        (t.status === 'open' || t.status === 'in-progress')
    ).length,
    waiting: tickets.filter((t) => t.status === 'waiting').length,
    resolved: tickets.filter((t) => t.status === 'resolved').length
  };

  const counts = {
    all: tickets.length,
    open: tickets.filter((t) => t.status === 'open').length,
    'in-progress': tickets.filter((t) => t.status === 'in-progress').length,
    waiting: kpis.waiting,
    resolved: kpis.resolved,
    unassigned: tickets.filter((t) => matchesQueue(t, 'unassigned', activeTechId)).length,
    mine: tickets.filter((t) => matchesQueue(t, 'mine', activeTechId)).length
  };

  return { counts, kpis };
}

function sanitizeAttachments(rawAttachments) {
  if (!Array.isArray(rawAttachments)) return [];
  return rawAttachments
    .filter((item) => item && typeof item.name === 'string' && item.name.trim().length > 0)
    .map((item) => ({
      name: item.name.trim(),
      size: typeof item.size === 'string' && item.size.trim() ? item.size.trim() : 'Adjunto',
      url: typeof item.url === 'string' && item.url.trim() ? item.url.trim() : '#'
    }));
}

function sanitizeDynamicFields(rawFields) {
  if (!rawFields || typeof rawFields !== 'object' || Array.isArray(rawFields)) {
    return {};
  }
  const clean = {};
  for (const [key, value] of Object.entries(rawFields)) {
    if (typeof key === 'string' && key.trim() && value !== undefined && value !== null) {
      const strVal = String(value).trim();
      if (strVal) {
        clean[key.trim()] = strVal;
      }
    }
  }
  return clean;
}

function resolveActorInfo(sessionContext, explicitActorName, explicitAvatar) {
  const { role, activeTechnicianId, technicians, defaultUser, admin } = sessionContext;
  const activeTech = technicians?.[activeTechnicianId];
  const adminProfile = admin || {
    name: 'Dirección TI',
    avatar: 'assets/avatar-admin.jpg'
  };

  let defaultAuthor = `${defaultUser.name} (Usuario)`;
  let defaultAvatar = defaultUser.avatar;
  let defaultMessageRole = 'user';

  if (role === 'admin') {
    defaultAuthor = `${adminProfile.name} (Admin)`;
    defaultAvatar = adminProfile.avatar || 'assets/avatar-admin.jpg';
    defaultMessageRole = 'agent';
  } else if (role === 'technician' && activeTech) {
    defaultAuthor = `${activeTech.name} - Soporte TI`;
    defaultAvatar = activeTech.avatar;
    defaultMessageRole = 'agent';
  }

  return {
    author:
      typeof explicitActorName === 'string' && explicitActorName.trim()
        ? explicitActorName.trim()
        : defaultAuthor,
    avatar:
      typeof explicitAvatar === 'string' && explicitAvatar.trim()
        ? explicitAvatar.trim()
        : defaultAvatar,
    messageRole: defaultMessageRole
  };
}

/**
 * GET /api/tickets
 */
async function listTickets(req, res, next) {
  try {
    const allTickets = await readJson('tickets.json', []);
    const { role, activeTechnicianId, technicians, defaultUser } = req.sessionContext;

    const currentUserEmail = String(
      req.headers['x-user-email'] || defaultUser?.email || ''
    ).trim();
    const currentUserName = String(defaultUser?.name || '').trim();

    // Si es rol usuario, solo se consideran sus propios tickets para listado y contadores
    const scopedTickets =
      role === 'user'
        ? allTickets.filter((ticket) => isTicketOwnedByUser(ticket, currentUserEmail, currentUserName))
        : allTickets;

    const requestedTechId =
      typeof req.query.techId === 'string' && technicians[req.query.techId]
        ? req.query.techId
        : activeTechnicianId;

    const queue =
      typeof req.query.queue === 'string' && VALID_QUEUES.has(req.query.queue)
        ? req.query.queue
        : 'all';

    const status =
      typeof req.query.status === 'string' && VALID_STATUSES.has(req.query.status)
        ? req.query.status
        : '';

    const category =
      typeof req.query.category === 'string' && VALID_CATEGORIES.has(req.query.category)
        ? req.query.category
        : '';

    const priority =
      typeof req.query.priority === 'string' && VALID_PRIORITIES.has(req.query.priority)
        ? req.query.priority
        : '';

    const assignee = typeof req.query.assignee === 'string' ? req.query.assignee.trim() : '';
    const queryNorm = normalizeText(req.query.q || '');

    const { counts, kpis } = computeCountsAndKpis(scopedTickets, requestedTechId);

    const filtered = scopedTickets.filter((ticket) => {
      if (role === 'technician' && !matchesQueue(ticket, queue, requestedTechId)) {
        return false;
      }
      if (status && ticket.status !== status) return false;
      if (category && ticket.category !== category) return false;
      if (priority && ticket.priority !== priority) return false;
      if (assignee === 'unassigned' && ticket.assignedTo) return false;
      if (assignee && assignee !== 'unassigned' && ticket.assignedTo !== assignee) return false;

      if (queryNorm) {
        const assignedName = ticket.assignedTo ? technicians[ticket.assignedTo]?.name || '' : '';
        const haystack = normalizeText(
          [
            ticket.id,
            ticket.subject,
            ticket.category,
            ticket.priority,
            ticket.requesterName,
            ticket.requesterDepartment,
            ticket.requesterEmail,
            assignedName,
            ticket.description
          ].join(' ')
        );
        if (!haystack.includes(queryNorm)) return false;
      }

      return true;
    });

    res.status(200).json({
      tickets: filtered,
      counts,
      kpis
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/tickets/:id
 */
async function getTicketById(req, res, next) {
  try {
    const ticketId = String(req.params.id || '').trim();
    const tickets = await readJson('tickets.json', []);
    const ticket = tickets.find((t) => t.id === ticketId);

    if (!ticket) {
      throw createHttpError(404, `No se encontró el ticket ${ticketId}.`);
    }

    if (req.sessionContext?.role === 'user') {
      const currentUserEmail = String(
        req.headers['x-user-email'] || req.sessionContext.defaultUser?.email || ''
      ).trim();
      const currentUserName = String(req.sessionContext.defaultUser?.name || '').trim();
      if (!isTicketOwnedByUser(ticket, currentUserEmail, currentUserName)) {
        throw createHttpError(403, 'No tienes permiso para consultar este ticket.');
      }
    }

    res.status(200).json({ ticket });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/tickets
 */
async function createTicket(req, res, next) {
  try {
    const { subject, category, priority, description } = req.body || {};

    if (typeof subject !== 'string' || !subject.trim()) {
      throw createHttpError(400, 'El campo "subject" es obligatorio.');
    }
    if (typeof category !== 'string' || !VALID_CATEGORIES.has(category)) {
      throw createHttpError(400, 'La "category" indicada no es válida.');
    }
    if (typeof priority !== 'string' || !VALID_PRIORITIES.has(priority)) {
      throw createHttpError(400, 'La "priority" indicada no es válida.');
    }
    if (typeof description !== 'string' || !description.trim()) {
      throw createHttpError(400, 'El campo "description" es obligatorio.');
    }

    const tickets = await readJson('tickets.json', []);
    const notifications = await readJson('notifications.json', []);
    const { defaultUser } = req.sessionContext;
    const now = getNowFormatted();
    const newId = generateUniqueTicketId(tickets, now.year);

    const body = req.body || {};
    const newTicket = {
      id: newId,
      subject: subject.trim(),
      category,
      priority,
      status: 'open',
      createdAt: now.iso,
      createdAtLabel: now.fullLabel,
      resolvedAt: null,
      requesterName:
        typeof body.requesterName === 'string' && body.requesterName.trim()
          ? body.requesterName.trim()
          : defaultUser.name,
      requesterDepartment:
        typeof body.requesterDepartment === 'string' && body.requesterDepartment.trim()
          ? body.requesterDepartment.trim()
          : defaultUser.department,
      requesterEmail:
        typeof body.requesterEmail === 'string' && body.requesterEmail.trim()
          ? body.requesterEmail.trim()
          : defaultUser.email,
      assignedTo: null,
      description: description.trim(),
      dynamicFields: sanitizeDynamicFields(body.dynamicFields),
      attachments: sanitizeAttachments(body.attachments),
      messages: [],
      csat: null
    };

    tickets.unshift(newTicket);

    const newNotification = {
      id: `notif-${Date.now()}`,
      ticketId: newId,
      title: `Nuevo ticket ${newId} registrado: ${newTicket.subject}`,
      time: now.shortTime,
      read: false
    };
    notifications.unshift(newNotification);

    await Promise.all([
      writeJson('tickets.json', tickets),
      writeJson('notifications.json', notifications)
    ]);

    res.status(201).json({
      ticket: newTicket,
      notification: newNotification
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/tickets/:id/status
 */
async function updateTicketStatus(req, res, next) {
  try {
    const ticketId = String(req.params.id || '').trim();
    const { status, actorName } = req.body || {};

    if (!VALID_STATUSES.has(status)) {
      throw createHttpError(400, 'Estado de ticket no válido.');
    }

    const tickets = await readJson('tickets.json', []);
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket) {
      throw createHttpError(404, `No se encontró el ticket ${ticketId}.`);
    }

    ticket.status = status;
    ticket.resolvedAt = status === 'resolved' ? new Date().toISOString() : null;

    const now = getNowFormatted();
    const { defaultUser } = req.sessionContext;
    const actor = resolveActorInfo(req.sessionContext, actorName);

    ticket.messages.push({
      id: `msg-${Date.now()}`,
      author: actor.author,
      role: actor.messageRole,
      visibility: 'public',
      avatar: actor.avatar,
      time: now.shortTime,
      datetime: now.iso,
      text: `Estado actualizado a "${STATUS_LABELS[status]}".`,
      attachments: []
    });

    const notifications = await readJson('notifications.json', []);
    const prefs = defaultUser.preferences || { notifyStatus: true };
    if (prefs.notifyStatus !== false) {
      notifications.unshift({
        id: `notif-${Date.now()}-${Math.floor(Math.random() * 100)}`,
        ticketId: ticket.id,
        title: `El ticket ${ticket.id} cambió a estado "${STATUS_LABELS[status]}"`,
        time: now.shortTime,
        read: false
      });
      await writeJson('notifications.json', notifications);
    }

    await writeJson('tickets.json', tickets);

    res.status(200).json({ ticket });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/tickets/:id/assign
 */
async function assignTicket(req, res, next) {
  try {
    const ticketId = String(req.params.id || '').trim();
    const { assignedTo, actorName } = req.body || {};
    const { technicians } = req.sessionContext;

    const isValidTech =
      assignedTo === null ||
      assignedTo === '' ||
      (typeof assignedTo === 'string' && Object.prototype.hasOwnProperty.call(technicians, assignedTo));

    if (!isValidTech) {
      throw createHttpError(400, 'Técnico asignado no válido.');
    }

    const tickets = await readJson('tickets.json', []);
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket) {
      throw createHttpError(404, `No se encontró el ticket ${ticketId}.`);
    }

    const nextAssignedTo = assignedTo ? String(assignedTo) : null;
    ticket.assignedTo = nextAssignedTo;

    if (nextAssignedTo && ticket.status === 'open') {
      ticket.status = 'in-progress';
    }

    const now = getNowFormatted();
    const actor = resolveActorInfo(req.sessionContext, actorName);
    const assigneeLabel = nextAssignedTo ? technicians[nextAssignedTo].name : 'Sin asignar';

    ticket.messages.push({
      id: `msg-${Date.now()}`,
      author: actor.author,
      role: 'agent',
      visibility: 'internal',
      avatar: actor.avatar,
      time: now.shortTime,
      datetime: now.iso,
      text: `Asignación actualizada a: ${assigneeLabel}.`,
      attachments: []
    });

    await writeJson('tickets.json', tickets);

    res.status(200).json({ ticket });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/tickets/:id/messages
 */
async function addTicketMessage(req, res, next) {
  try {
    const ticketId = String(req.params.id || '').trim();
    const body = req.body || {};
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const attachments = sanitizeAttachments(body.attachments);
    const visibility = body.visibility === 'internal' ? 'internal' : 'public';

    if (!text && attachments.length === 0) {
      throw createHttpError(400, 'Debes indicar un mensaje o al menos un archivo adjunto.');
    }

    const tickets = await readJson('tickets.json', []);
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket) {
      throw createHttpError(404, `No se encontró el ticket ${ticketId}.`);
    }

    const { role, activeTechnicianId, technicians, defaultUser, admin } = req.sessionContext;
    const activeTech = technicians[activeTechnicianId];
    const now = getNowFormatted();
    const actor = resolveActorInfo(req.sessionContext, body.author, body.avatar);

    const messageRole =
      body.role === 'agent' || body.role === 'user'
        ? body.role
        : actor.messageRole;

    const newMessage = {
      id: `msg-${Date.now()}`,
      author: actor.author,
      role: messageRole,
      visibility,
      avatar: actor.avatar,
      time: now.shortTime,
      datetime: now.iso,
      text:
        text ||
        (visibility === 'internal'
          ? 'Nota interna con adjunto.'
          : 'Adjunto archivo(s) de soporte.'),
      attachments
    };

    ticket.messages.push(newMessage);

    if (visibility === 'public') {
      if (messageRole === 'agent') {
        if (!ticket.assignedTo && role === 'technician' && activeTech) {
          ticket.assignedTo = activeTech.id;
        }
        if (ticket.status === 'open') {
          ticket.status = 'in-progress';
        }

        const prefs = defaultUser.preferences || { notifyReplies: true };
        if (prefs.notifyReplies !== false) {
          const notifications = await readJson('notifications.json', []);
          const senderName =
            role === 'admin'
              ? `${admin?.name || 'Dirección TI'} (Admin)`
              : activeTech
                ? `${activeTech.name} (Soporte TI)`
                : 'Soporte TI';
          notifications.unshift({
            id: `notif-${Date.now()}-${Math.floor(Math.random() * 100)}`,
            ticketId: ticket.id,
            title: `${senderName} respondió en ${ticket.id}`,
            time: now.shortTime,
            read: false
          });
          await writeJson('notifications.json', notifications);
        }
      } else if (messageRole === 'user' && ticket.status === 'waiting') {
        ticket.status = 'in-progress';
      }
    }

    await writeJson('tickets.json', tickets);

    res.status(201).json({
      message: newMessage,
      ticket
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/tickets/:id/csat
 */
async function submitTicketCsat(req, res, next) {
  try {
    const ticketId = String(req.params.id || '').trim();
    const { rating, resolved, comment } = req.body || {};

    const numericRating = Number(rating);
    if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
      throw createHttpError(400, 'La valoración "rating" debe ser un número entero entre 1 y 5.');
    }

    if (typeof resolved !== 'string' || !VALID_CSAT_RESOLVED.has(resolved)) {
      throw createHttpError(400, 'El campo "resolved" debe ser "yes", "partial" o "no".');
    }

    const tickets = await readJson('tickets.json', []);
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket) {
      throw createHttpError(404, `No se encontró el ticket ${ticketId}.`);
    }

    if (ticket.status !== 'resolved') {
      throw createHttpError(
        400,
        'Solo se puede registrar la encuesta CSAT cuando el ticket está resuelto.'
      );
    }

    ticket.csat = {
      rating: numericRating,
      resolved,
      comment: typeof comment === 'string' ? comment.trim() : '',
      submittedAt: new Date().toISOString()
    };

    await writeJson('tickets.json', tickets);

    res.status(200).json({ ticket });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/tickets/:id
 */
async function deleteTicket(req, res, next) {
  try {
    if (!req.sessionContext || req.sessionContext.role !== 'admin') {
      return res.status(403).json({
        error: 'Solo el rol administrador puede eliminar incidencias.'
      });
    }

    const ticketId = String(req.params.id || '').trim();
    const [rawTickets, rawNotifications] = await Promise.all([
      readJson('tickets.json', []),
      readJson('notifications.json', [])
    ]);

    const tickets = Array.isArray(rawTickets) ? rawTickets : [];
    const notifications = Array.isArray(rawNotifications) ? rawNotifications : [];

    const ticketIndex = tickets.findIndex((t) => t.id === ticketId);
    if (ticketIndex === -1) {
      throw createHttpError(404, `No se encontró el ticket ${ticketId}.`);
    }

    tickets.splice(ticketIndex, 1);
    const cleanedNotifications = notifications.filter((n) => n.ticketId !== ticketId);
    const removedNotificationsCount = notifications.length - cleanedNotifications.length;

    await Promise.all([
      writeJson('tickets.json', tickets),
      writeJson('notifications.json', cleanedNotifications)
    ]);

    return res.status(200).json({
      deleted: true,
      id: ticketId,
      removedNotificationsCount
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listTickets,
  getTicketById,
  createTicket,
  updateTicketStatus,
  assignTicket,
  addTicketMessage,
  submitTicketCsat,
  deleteTicket
};