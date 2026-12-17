const { readJson } = require('../services/jsonStore');

// Umbrales configurables de SLA básico (en horas)
const SLA_HIGH_PRIORITY_HOURS = 24;
const SLA_UNASSIGNED_HOURS = 72;

// Umbral de sobrecarga operativa por técnico
const OVERLOAD_SHARE_THRESHOLD = 60;
const OVERLOAD_MIN_ACTIVE_TICKETS = 2;

const STATUS_ITEMS = [
  { key: 'open', label: 'Abierto' },
  { key: 'in-progress', label: 'En curso' },
  { key: 'waiting', label: 'Esperando respuesta' },
  { key: 'resolved', label: 'Resuelto' }
];

const CATEGORY_ITEMS = [
  { key: 'software', label: 'Software y aplicaciones' },
  { key: 'hardware', label: 'Equipos y hardware' },
  { key: 'accesos', label: 'Accesos, cuentas y VPN' },
  { key: 'red', label: 'Red y conectividad' },
  { key: 'otros', label: 'Otros / Consulta general' }
];

const PRIORITY_ITEMS = [
  { key: 'alta', label: 'Alta' },
  { key: 'media', label: 'Media' },
  { key: 'baja', label: 'Baja' }
];

const PRIORITY_RANK = { alta: 3, media: 2, baja: 1 };

/**
 * Redondea a 1 decimal protegiendo contra NaN e Infinity.
 */
function roundOneDecimal(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10) / 10;
}

/**
 * Calcula un porcentaje seguro (0 si el denominador es 0 o inválido).
 */
function calculatePercent(part, total) {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }
  return roundOneDecimal((part / total) * 100);
}

/**
 * Extrae una valoración CSAT válida (1 a 5) solo de tickets resueltos.
 */
function getValidCsatRating(ticket) {
  if (!ticket || ticket.status !== 'resolved' || !ticket.csat) return null;
  const rating = Number(ticket.csat.rating);
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) return null;
  return rating;
}

/**
 * Calcula las horas entre createdAt y resolvedAt si ambos son válidos.
 * Los tickets antiguos sin resolvedAt se omiten al promediar.
 */
function getResolutionHours(ticket) {
  if (!ticket || ticket.status !== 'resolved' || !ticket.createdAt || !ticket.resolvedAt) {
    return null;
  }
  const createdMs = Date.parse(ticket.createdAt);
  const resolvedMs = Date.parse(ticket.resolvedAt);
  if (!Number.isFinite(createdMs) || !Number.isFinite(resolvedMs)) return null;

  const diffHours = (resolvedMs - createdMs) / (1000 * 60 * 60);
  if (!Number.isFinite(diffHours) || diffHours < 0) return null;
  return diffHours;
}

/**
 * Calcula la antigüedad en horas de un ticket activo desde createdAt hasta ahora.
 */
function getTicketAgeHours(ticket, nowMs) {
  if (!ticket || !ticket.createdAt) return null;
  const createdMs = Date.parse(ticket.createdAt);
  if (!Number.isFinite(createdMs)) return null;

  const diffHours = (nowMs - createdMs) / (1000 * 60 * 60);
  if (!Number.isFinite(diffHours) || diffHours < 0) return 0;
  return roundOneDecimal(diffHours);
}

/**
 * Evalúa si un ticket activo supera los umbrales de SLA básico:
 * - Prioridad alta sin resolver > 24 h
 * - Ticket activo sin asignar > 72 h
 */
function evaluateTicketSla(ticket, nowMs) {
  if (!ticket || ticket.status === 'resolved') {
    return { ageHours: null, isStagnant: false, slaAlert: null };
  }

  const ageHours = getTicketAgeHours(ticket, nowMs);
  if (ageHours === null) {
    return { ageHours: null, isStagnant: false, slaAlert: null };
  }

  if (ticket.priority === 'alta' && ageHours > SLA_HIGH_PRIORITY_HOURS) {
    return {
      ageHours,
      isStagnant: true,
      slaAlert: `SLA excedido • +${SLA_HIGH_PRIORITY_HOURS} h`
    };
  }

  if (!ticket.assignedTo && ageHours > SLA_UNASSIGNED_HOURS) {
    return {
      ageHours,
      isStagnant: true,
      slaAlert: `SLA excedido • +${SLA_UNASSIGNED_HOURS} h sin asignar`
    };
  }

  return { ageHours, isStagnant: false, slaAlert: null };
}

/**
 * Promedio numérico seguro (null si la lista está vacía).
 */
function averageOrNull(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sum = values.reduce((acc, current) => acc + current, 0);
  return roundOneDecimal(sum / values.length);
}

/**
 * Normaliza la lista de técnicos desde users.json (soporta objeto o array).
 */
function extractTechnicianList(usersData, fallbackTechnicians) {
  const rawTechs = usersData?.technicians ?? fallbackTechnicians ?? {};
  if (Array.isArray(rawTechs)) {
    return rawTechs
      .filter((tech) => tech && typeof tech === 'object' && tech.id)
      .map((tech) => ({
        ...tech,
        specialties: Array.isArray(tech.specialties) ? tech.specialties : []
      }));
  }
  if (rawTechs && typeof rawTechs === 'object') {
    return Object.entries(rawTechs).map(([key, tech]) => ({
      id: tech?.id || key,
      name: tech?.name || key,
      ...(tech || {}),
      specialties: Array.isArray(tech?.specialties) ? tech.specialties : []
    }));
  }
  return [];
}

/**
 * Construye un desglose ordenado usando un catálogo fijo.
 */
function buildCatalogBreakdown(tickets, fieldName, catalogItems) {
  const counts = new Map(catalogItems.map((item) => [item.key, 0]));
  tickets.forEach((ticket) => {
    const key = ticket?.[fieldName];
    if (counts.has(key)) {
      counts.set(key, counts.get(key) + 1);
    }
  });

  const total = tickets.length;
  return catalogItems.map((item) => {
    const count = counts.get(item.key) || 0;
    return {
      key: item.key,
      label: item.label,
      count,
      percentage: calculatePercent(count, total)
    };
  });
}

/**
 * Agrupa incidencias por departamento (requesterDepartment).
 */
function buildDepartmentBreakdown(tickets) {
  const groups = new Map();
  tickets.forEach((ticket) => {
    const rawDept = String(ticket?.requesterDepartment || '').trim() || 'Sin departamento';
    const normalizedKey = rawDept.toLowerCase();
    if (!groups.has(normalizedKey)) {
      groups.set(normalizedKey, { key: normalizedKey, label: rawDept, count: 0 });
    }
    groups.get(normalizedKey).count += 1;
  });

  const total = tickets.length;
  return Array.from(groups.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'es'))
    .map((item) => ({
      key: item.key,
      label: item.label,
      count: item.count,
      percentage: calculatePercent(item.count, total)
    }));
}

/**
 * Resume métricas de rendimiento y balanceo de carga de un técnico o de la cola "Sin asignar".
 */
function summarizeAssigneeMetrics(
  id,
  name,
  specialties,
  groupTickets,
  globalResolvedCount,
  globalActiveCount,
  isUnassigned = false
) {
  const assignedTotal = groupTickets.length;
  const resolvedCount = groupTickets.filter((t) => t.status === 'resolved').length;
  const activeCount = assignedTotal - resolvedCount;
  const csatRatings = groupTickets
    .map((t) => getValidCsatRating(t))
    .filter((rating) => rating !== null);

  const activeLoadShare = calculatePercent(activeCount, globalActiveCount);
  const isOverloaded =
    !isUnassigned &&
    activeCount >= OVERLOAD_MIN_ACTIVE_TICKETS &&
    activeLoadShare > OVERLOAD_SHARE_THRESHOLD;

  return {
    id,
    name,
    specialties: Array.isArray(specialties) ? specialties : [],
    assignedTotal,
    activeCount,
    resolvedCount,
    resolutionRateIndividual:
      isUnassigned || assignedTotal === 0
        ? null
        : calculatePercent(resolvedCount, assignedTotal),
    teamResolvedShare: calculatePercent(resolvedCount, globalResolvedCount),
    activeLoadShare,
    isOverloaded,
    avgCsat: averageOrNull(csatRatings)
  };
}

/**
 * GET /api/admin/metrics
 * Endpoint protegido para el Panel Ejecutivo del rol Administrador / Jefe.
 */
async function getAdminMetrics(req, res, next) {
  try {
    if (!req.sessionContext || req.sessionContext.role !== 'admin') {
      return res.status(403).json({
        error: 'Acceso restringido al rol administrador.'
      });
    }

    const [rawTickets, usersData] = await Promise.all([
      readJson('tickets.json', []),
      readJson('users.json', {})
    ]);

    const tickets = Array.isArray(rawTickets) ? rawTickets : [];
    const nowMs = Date.now();
    const totalTickets = tickets.length;

    const openCount = tickets.filter((t) => t.status === 'open').length;
    const inProgressCount = tickets.filter((t) => t.status === 'in-progress').length;
    const waitingCount = tickets.filter((t) => t.status === 'waiting').length;
    const resolvedCount = tickets.filter((t) => t.status === 'resolved').length;
    const activeTicketsCount = Math.max(0, totalTickets - resolvedCount);
    const unassignedActiveCount = tickets.filter(
      (t) => !t.assignedTo && t.status !== 'resolved'
    ).length;

    const csatRatings = tickets
      .map((t) => getValidCsatRating(t))
      .filter((rating) => rating !== null);

    const resolutionHoursList = tickets
      .map((t) => getResolutionHours(t))
      .filter((hours) => hours !== null);

    // Evaluar SLA de todos los tickets activos
    const slaByTicketId = {};
    let stagnantCount = 0;
    const criticalTickets = [];

    tickets.forEach((ticket) => {
      const sla = evaluateTicketSla(ticket, nowMs);
      if (sla.isStagnant) {
        stagnantCount += 1;
        slaByTicketId[ticket.id] = sla;
      }

      const isBaseCritical =
        ticket.status !== 'resolved' &&
        ticket.priority === 'alta' &&
        (ticket.status === 'open' || !ticket.assignedTo);

      if (ticket.status !== 'resolved' && (isBaseCritical || sla.isStagnant)) {
        criticalTickets.push({
          ...ticket,
          ageHours: sla.ageHours,
          isStagnant: sla.isStagnant,
          slaAlert: sla.slaAlert
        });
      }
    });

    // Priorizar estancados al inicio, luego prioridad alta, luego mayor antigüedad
    criticalTickets.sort((a, b) => {
      if (a.isStagnant !== b.isStagnant) return a.isStagnant ? -1 : 1;
      const prioDiff = (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0);
      if (prioDiff !== 0) return prioDiff;
      const ageDiff = (b.ageHours ?? -1) - (a.ageHours ?? -1);
      if (ageDiff !== 0) return ageDiff;
      return (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0);
    });

    const overview = {
      totalTickets,
      activeTicketsCount,
      openCount,
      inProgressCount,
      waitingCount,
      resolvedCount,
      unassignedActiveCount,
      stagnantCount,
      globalResolutionRate: calculatePercent(resolvedCount, totalTickets),
      avgCsat: averageOrNull(csatRatings),
      csatResponsesCount: csatRatings.length,
      avgResolutionHours: averageOrNull(resolutionHoursList)
    };

    const technicianList = extractTechnicianList(
      usersData,
      req.sessionContext.technicians
    );
    const techNameMap = new Map(technicianList.map((tech) => [tech.id, tech.name || tech.id]));

    const technicians = technicianList.map((tech) => {
      const techTickets = tickets.filter((t) => t.assignedTo === tech.id);
      return summarizeAssigneeMetrics(
        tech.id,
        tech.name || tech.id,
        tech.specialties,
        techTickets,
        resolvedCount,
        activeTicketsCount,
        false
      );
    });

    const unassignedTickets = tickets.filter((t) => !t.assignedTo);
    const unassigned = summarizeAssigneeMetrics(
      'unassigned',
      'Sin asignar',
      [],
      unassignedTickets,
      resolvedCount,
      activeTicketsCount,
      true
    );

    const breakdowns = {
      byStatus: buildCatalogBreakdown(tickets, 'status', STATUS_ITEMS),
      byCategory: buildCatalogBreakdown(tickets, 'category', CATEGORY_ITEMS),
      byPriority: buildCatalogBreakdown(tickets, 'priority', PRIORITY_ITEMS),
      byDepartment: buildDepartmentBreakdown(tickets)
    };

    // Bloque consolidado de encuestas CSAT recientes
    const recentCsat = tickets
      .filter((t) => getValidCsatRating(t) !== null)
      .map((t) => ({
        ticketId: t.id,
        subject: t.subject,
        requesterName: t.requesterName || 'Usuario',
        technicianId: t.assignedTo || null,
        technicianName: t.assignedTo ? techNameMap.get(t.assignedTo) || t.assignedTo : 'Sin asignar',
        rating: Number(t.csat.rating),
        resolved: t.csat.resolved || 'yes',
        comment: String(t.csat.comment || '').trim(),
        submittedAt: t.csat.submittedAt || t.resolvedAt || null
      }))
      .sort((a, b) => (Date.parse(b.submittedAt || '') || 0) - (Date.parse(a.submittedAt || '') || 0));

    return res.status(200).json({
      overview,
      technicians,
      unassigned,
      breakdowns,
      criticalTickets,
      slaByTicketId,
      recentCsat,
      slaThresholds: {
        highPriorityHours: SLA_HIGH_PRIORITY_HOURS,
        unassignedHours: SLA_UNASSIGNED_HOURS
      },
      generatedAt: new Date().toISOString()
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAdminMetrics
};