const { readJson } = require('../services/jsonStore');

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
 * Calcula las horas entre createdAt y resolvedAt si ambos existen y son válidos.
 * Los tickets antiguos sin resolvedAt o con diferencias negativas se omiten.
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
 * Calcula el promedio numérico de una lista o devuelve null si está vacía.
 */
function averageOrNull(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sum = values.reduce((acc, current) => acc + current, 0);
  return roundOneDecimal(sum / values.length);
}

/**
 * Construye una lista de técnicos compatible tanto si users.json guarda
 * "technicians" como objeto ({ 'tech-ana': {...} }) o como array ([{...}]).
 */
function extractTechnicianList(usersData, fallbackTechnicians) {
  const rawTechs = usersData?.technicians ?? fallbackTechnicians ?? {};
  if (Array.isArray(rawTechs)) {
    return rawTechs.filter((tech) => tech && typeof tech === 'object' && tech.id);
  }
  if (rawTechs && typeof rawTechs === 'object') {
    return Object.entries(rawTechs).map(([key, tech]) => ({
      id: tech?.id || key,
      name: tech?.name || key,
      ...(tech || {})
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
 * Resume las métricas de un conjunto de tickets asignados a un técnico o sin asignar.
 */
function summarizeAssigneeMetrics(id, name, groupTickets, globalResolvedCount, isUnassigned = false) {
  const assignedTotal = groupTickets.length;
  const resolvedCount = groupTickets.filter((t) => t.status === 'resolved').length;
  const activeCount = assignedTotal - resolvedCount;
  const csatRatings = groupTickets
    .map((t) => getValidCsatRating(t))
    .filter((rating) => rating !== null);

  return {
    id,
    name,
    assignedTotal,
    activeCount,
    resolvedCount,
    resolutionRateIndividual:
      isUnassigned || assignedTotal === 0
        ? null
        : calculatePercent(resolvedCount, assignedTotal),
    teamResolvedShare: calculatePercent(resolvedCount, globalResolvedCount),
    avgCsat: averageOrNull(csatRatings)
  };
}

/**
 * GET /api/admin/metrics
 * Endpoint protegido para el panel ejecutivo del rol Administrador / Jefe.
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
    const totalTickets = tickets.length;

    const openCount = tickets.filter((t) => t.status === 'open').length;
    const inProgressCount = tickets.filter((t) => t.status === 'in-progress').length;
    const waitingCount = tickets.filter((t) => t.status === 'waiting').length;
    const resolvedCount = tickets.filter((t) => t.status === 'resolved').length;
    const unassignedActiveCount = tickets.filter(
      (t) => !t.assignedTo && t.status !== 'resolved'
    ).length;

    const csatRatings = tickets
      .map((t) => getValidCsatRating(t))
      .filter((rating) => rating !== null);

    const resolutionHoursList = tickets
      .map((t) => getResolutionHours(t))
      .filter((hours) => hours !== null);

    const overview = {
      totalTickets,
      openCount,
      inProgressCount,
      waitingCount,
      resolvedCount,
      unassignedActiveCount,
      globalResolutionRate: calculatePercent(resolvedCount, totalTickets),
      avgCsat: averageOrNull(csatRatings),
      csatResponsesCount: csatRatings.length,
      avgResolutionHours: averageOrNull(resolutionHoursList)
    };

    const technicianList = extractTechnicianList(
      usersData,
      req.sessionContext.technicians
    );

    const technicians = technicianList.map((tech) => {
      const techTickets = tickets.filter((t) => t.assignedTo === tech.id);
      return summarizeAssigneeMetrics(
        tech.id,
        tech.name || tech.id,
        techTickets,
        resolvedCount,
        false
      );
    });

    const unassignedTickets = tickets.filter((t) => !t.assignedTo);
    const unassigned = summarizeAssigneeMetrics(
      'unassigned',
      'Sin asignar',
      unassignedTickets,
      resolvedCount,
      true
    );

    const breakdowns = {
      byStatus: buildCatalogBreakdown(tickets, 'status', STATUS_ITEMS),
      byCategory: buildCatalogBreakdown(tickets, 'category', CATEGORY_ITEMS),
      byPriority: buildCatalogBreakdown(tickets, 'priority', PRIORITY_ITEMS),
      byDepartment: buildDepartmentBreakdown(tickets)
    };

    const criticalTickets = tickets
      .filter(
        (t) =>
          t.status !== 'resolved' &&
          t.priority === 'alta' &&
          (t.status === 'open' || !t.assignedTo)
      )
      .sort((a, b) => {
        const msA = Date.parse(a.createdAt || '') || 0;
        const msB = Date.parse(b.createdAt || '') || 0;
        return msB - msA;
      });

    return res.status(200).json({
      overview,
      technicians,
      unassigned,
      breakdowns,
      criticalTickets,
      generatedAt: new Date().toISOString()
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAdminMetrics
};