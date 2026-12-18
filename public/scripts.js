/**
 * TicketJC - Portal de Incidencias (Frontend JS conectado a Node.js + Express + JSON)
 * - Autenticación por correo y contraseña contra POST /api/session/login para 3 roles:
 *   'user', 'technician' y 'admin'.
 * - Respaldo de pruebas por URL si no hay sesión guardada:
 *   ?role=user | ?role=technician&tech=tech-ana | ?role=technician&tech=tech-carlos | ?role=admin
 */

// ============================================================================
// 1. CATÁLOGOS DE INTERFAZ
// ============================================================================

const CATEGORY_CONFIG = {
  software: {
    label: 'Software y aplicaciones',
    coverageSchedule: 'Lunes a Viernes • 08:00 - 18:00',
    coverageStatus: 'Cobertura activa • Respuesta estimada < 2 h',
    dynamicFields: [
      { id: 'dyn-software-app', name: 'application', label: 'Aplicación o sistema afectado', placeholder: 'Ej. ERP (SAP), Correo corporativo, Intranet' },
      { id: 'dyn-software-error', name: 'errorCode', label: 'Código o mensaje de error (si aparece)', placeholder: 'Ej. ERR_CONN_TIMEOUT' }
    ]
  },
  hardware: {
    label: 'Equipos y hardware',
    coverageSchedule: 'Lunes a Viernes • 08:30 - 17:30',
    coverageStatus: 'Soporte presencial y remoto disponible',
    dynamicFields: [
      { id: 'dyn-hardware-asset', name: 'assetCode', label: 'Código o número de serie del equipo', placeholder: 'Ej. EQ-1042 o MON-2094' },
      { id: 'dyn-hardware-location', name: 'location', label: 'Sede, planta o puesto de trabajo', placeholder: 'Ej. Oficina Central - Planta 2' }
    ]
  },
  accesos: {
    label: 'Accesos, cuentas y VPN',
    coverageSchedule: 'Lunes a Viernes • 07:30 - 19:00',
    coverageStatus: 'Prioridad alta en desbloqueo de cuentas',
    dynamicFields: [
      { id: 'dyn-access-resource', name: 'targetResource', label: 'Sistema, carpeta o VPN solicitada', placeholder: 'Ej. VPN Corporativa, Carpeta Finanzas' },
      { id: 'dyn-access-user', name: 'affectedAccount', label: 'Usuario o correo corporativo afectado', placeholder: 'Ej. usuario@empresa.com' }
    ]
  },
  red: {
    label: 'Red y conectividad',
    coverageSchedule: 'Lunes a Viernes • 08:00 - 18:00',
    coverageStatus: 'Monitorización continua de red',
    dynamicFields: [
      { id: 'dyn-network-type', name: 'connectionType', label: 'Tipo de conexión afectada', placeholder: 'Ej. Wi-Fi corporativo, Cable Ethernet, VPN' },
      { id: 'dyn-network-zone', name: 'networkZone', label: 'Sala o zona de oficina', placeholder: 'Ej. Sala de reuniones B / Puesto 14' }
    ]
  },
  otros: {
    label: 'Otros / Consulta general',
    coverageSchedule: 'Lunes a Viernes • 09:00 - 17:00',
    coverageStatus: 'Atención general de soporte',
    dynamicFields: [
      { id: 'dyn-other-area', name: 'relatedArea', label: 'Área o servicio relacionado', placeholder: 'Ej. Telefonía, Salas, Solicitud general' }
    ]
  }
};

const FIELD_LABELS = {
  application: 'Aplicación afectada',
  errorCode: 'Código de error',
  assetCode: 'Código de equipo',
  location: 'Ubicación / Sede',
  targetResource: 'Recurso / Sistema',
  affectedAccount: 'Cuenta afectada',
  connectionType: 'Tipo de conexión',
  networkZone: 'Zona / Sala',
  relatedArea: 'Área relacionada'
};

const PRIORITY_CONFIG = {
  alta: { label: 'Alta', hint: 'Alta: Bloqueo total del trabajo, caída de servicio crítico o imposibilidad de acceso.' },
  media: { label: 'Media', hint: 'Media: Incidencia relevante que dificulta tareas, pero existe una alternativa temporal.' },
  baja: { label: 'Baja', hint: 'Baja: Consulta general, ajuste menor o petición sin urgencia operativa.' }
};

const STATUS_META = {
  open: { label: 'Abierto', badgeClass: 'status-badge--open' },
  'in-progress': { label: 'En curso', badgeClass: 'status-badge--in-progress' },
  waiting: { label: 'Esperando respuesta', badgeClass: 'status-badge--waiting' },
  resolved: { label: 'Resuelto', badgeClass: 'status-badge--resolved' }
};

const FALLBACK_USER = {
  name: 'Javier Castro',
  department: 'Operaciones y Sistemas',
  email: 'javier.castro@empresa.com',
  avatar: 'assets/avatar-usuario.jpg',
  preferences: { notifyReplies: true, notifyStatus: true }
};

// ============================================================================
// 2. ESTADO GLOBAL Y PERSISTENCIA DE SESIÓN
// ============================================================================

const SESSION_STORAGE_KEY = 'ticketjc_session_v1';
const THEME_STORAGE_KEY = 'ticketjc_theme_v1';
const urlParams = new URLSearchParams(window.location.search);
const requestedRoleHeader = urlParams.get('role') || '';
const requestedTechHeader = urlParams.get('tech') || '';

function applyThemeMode(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  const toggleBtn = dom.themeToggleBtn || document.getElementById('theme-toggle-btn');
  const toggleIcon = dom.themeToggleIcon || document.getElementById('theme-toggle-icon');
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-pressed', String(isDark));
    toggleBtn.setAttribute('title', isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
  }
  if (toggleIcon) {
    toggleIcon.textContent = isDark ? '☀' : '☾';
  }
}

function initThemeToggle() {
  let savedTheme = 'light';
  try {
    savedTheme = localStorage.getItem(THEME_STORAGE_KEY) || 'light';
  } catch {
    savedTheme = 'light';
  }
  applyThemeMode(savedTheme === 'dark' ? 'dark' : 'light');

  const toggleBtn = dom.themeToggleBtn || document.getElementById('theme-toggle-btn');
  toggleBtn?.addEventListener('click', () => {
    const currentIsDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const nextTheme = currentIsDark ? 'light' : 'dark';
    applyThemeMode(nextTheme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignorar errores de acceso a localStorage
    }
  });
}

function loadSavedSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.role) {
      return parsed;
    }
  } catch {
    // Ignorar errores de acceso a sessionStorage
  }
  return null;
}

function saveSessionToStorage(sessionPayload) {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionPayload));
  } catch {
    // Ignorar errores de acceso a sessionStorage
  }
}

function clearSavedSession() {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignorar errores de acceso a sessionStorage
  }
}

const savedSession = loadSavedSession();

const state = {
  isAuthenticated: Boolean(savedSession?.role || requestedRoleHeader),
  authenticatedSession: savedSession,
  sessionRole: 'user',
  activeTechnicianId: 'tech-ana',
  activeView: 'tickets',
  defaultUser: structuredClone(FALLBACK_USER),
  user: structuredClone(FALLBACK_USER),
  technicians: {},
  guides: [],
  tickets: [],
  notifications: [],

  // Estado Panel Admin
  adminMetrics: null,
  adminSearchQuery: '',
  adminStatusFilter: '',
  adminPriorityFilter: '',
  adminCategoryFilter: '',
  adminAssigneeFilter: '',
  adminAuditTicketId: null,

  // Estado Usuario final
  selectedTicketId: null,
  activeTab: 'all',
  searchQuery: '',
  categoryFilter: '',
  priorityFilter: '',
  helpSearchQuery: '',
  expandedMobileCards: new Set(),

  // Estado Técnico TIC
  techSelectedTicketId: null,
  techActiveQueue: 'all',
  techSearchQuery: '',
  techCategoryFilter: '',
  techPriorityFilter: '',
  techAssigneeFilter: ''
};

// ============================================================================
// 3. CAPA DE COMUNICACIÓN CON EL BACKEND (FETCH API)
// ============================================================================

async function apiFetch(endpoint, options = {}) {
  const activeRole = state.authenticatedSession?.role || requestedRoleHeader;
  const activeTech = state.authenticatedSession?.activeTechnicianId || requestedTechHeader;
  const activeUserEmail =
    activeRole === 'user'
      ? state.authenticatedSession?.profile?.email || state.user?.email || ''
      : '';

  const headers = {
    Accept: 'application/json',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(activeRole ? { 'x-ticketjc-role': activeRole } : {}),
    ...(activeTech ? { 'x-tech-id': activeTech } : {}),
    ...(activeUserEmail ? { 'x-user-email': activeUserEmail } : {}),
    ...(options.headers || {})
  };

  const response = await fetch(endpoint, { ...options, headers });

  let payload = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    payload = await response.json();
  }

  if (!response.ok) {
    const defaultMsg =
      response.status === 403
        ? 'No tienes permisos para acceder a este recurso.'
        : `Error HTTP ${response.status} al consultar ${endpoint}`;
    const error = new Error(payload?.error || defaultMsg);
    error.status = response.status;
    throw error;
  }

  return payload;
}

function upsertTicketInState(updatedTicket) {
  if (!updatedTicket || !updatedTicket.id) return;
  const index = state.tickets.findIndex((t) => t.id === updatedTicket.id);
  if (index >= 0) state.tickets[index] = updatedTicket;
  else state.tickets.unshift(updatedTicket);
}

async function fetchSession() {
  const data = await apiFetch('/api/session');
  const allowedRoles = new Set(['user', 'technician', 'admin']);
  const resolvedRole = state.authenticatedSession?.role || data.role;
  state.sessionRole = allowedRoles.has(resolvedRole) ? resolvedRole : 'user';
  state.activeTechnicianId =
    state.authenticatedSession?.activeTechnicianId || data.activeTechnicianId || 'tech-ana';
  state.technicians = data.technicians || {};
  state.defaultUser = {
    ...structuredClone(FALLBACK_USER),
    ...(data.defaultUser || {}),
    preferences: { ...FALLBACK_USER.preferences, ...(data.defaultUser?.preferences || {}) }
  };

  const profileSource =
    state.authenticatedSession?.profile ||
    (state.sessionRole === 'admin'
      ? data.admin
      : state.sessionRole === 'technician'
        ? state.technicians[state.activeTechnicianId]
        : data.profile) ||
    state.defaultUser;

  state.user = {
    ...structuredClone(state.defaultUser),
    ...profileSource,
    preferences: { ...state.defaultUser.preferences, ...(profileSource.preferences || {}) }
  };
}

async function fetchTickets() {
  const data = await apiFetch('/api/tickets');
  state.tickets = Array.isArray(data.tickets) ? data.tickets : [];
}

async function fetchTicketById(ticketId) {
  if (!ticketId) return null;
  const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticketId)}`);
  if (data?.ticket) {
    upsertTicketInState(data.ticket);
    return data.ticket;
  }
  return null;
}

async function fetchNotifications() {
  const data = await apiFetch('/api/notifications');
  state.notifications = Array.isArray(data.notifications) ? data.notifications : [];
}

async function fetchGuides() {
  const data = await apiFetch('/api/guides');
  state.guides = Array.isArray(data.guides) ? data.guides : [];
}

async function fetchAdminMetrics() {
  setAdminErrorBanner('');
  try {
    const data = await apiFetch('/api/admin/metrics');
    state.adminMetrics = data;
    return data;
  } catch (err) {
    state.adminMetrics = null;
    setAdminErrorBanner(
      err.message ||
        (err.status === 403
          ? 'Acceso restringido al rol administrador.'
          : 'No se pudieron cargar las métricas de administración.')
    );
    throw err;
  }
}

// ============================================================================
// 4. REFERENCIAS AL DOM
// ============================================================================

const dom = {
  // Pantalla de inicio de sesión
  loginScreen: document.getElementById('login-screen'),
  loginForm: document.getElementById('login-form'),
  loginEmailInput: document.getElementById('login-email-input'),
  loginPasswordInput: document.getElementById('login-password-input'),
  loginSubmitBtn: document.getElementById('login-submit-btn'),
  loginErrorBanner: document.getElementById('login-error-banner'),

  desktopNavLinks: document.querySelectorAll('#desktop-nav .main-nav__link'),
  mobileNavLinks: document.querySelectorAll('#mobile-bottom-nav .bottom-nav__link'),
  desktopNavTicketsItem: document.getElementById('desktop-nav-tickets-item'),
  mobileNavTicketsItem: document.getElementById('mobile-nav-tickets-item'),
  mobileNavCreateItem: document.getElementById('mobile-nav-create-item'),
  desktopNavTechItem: document.getElementById('desktop-nav-technician-item'),
  mobileNavTechItem: document.getElementById('mobile-nav-technician-item'),
  desktopNavAdminItem: document.getElementById('desktop-nav-admin-item'),
  mobileNavAdminItem: document.getElementById('mobile-nav-admin-item'),
  homeSection: document.getElementById('home-section'),
  ticketsView: document.getElementById('tickets-view'),
  technicianView: document.getElementById('technician-view'),
  adminView: document.getElementById('admin-view'),
  helpCenterSection: document.getElementById('help-center-section'),

  globalSearchForm: document.getElementById('global-search-form'),
  globalSearchInput: document.getElementById('global-search-input'),
  helpButton: document.getElementById('help-button'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  themeToggleIcon: document.getElementById('theme-toggle-icon'),

  notificationsWrapper: document.getElementById('notifications-wrapper'),
  notificationsButton: document.getElementById('notifications-button'),
  notificationsBadge: document.getElementById('notifications-badge'),
  notificationsPopover: document.getElementById('notifications-popover'),
  markAllReadBtn: document.getElementById('mark-all-read-btn'),
  notificationsList: document.getElementById('notifications-list'),
  notificationsEmptyState: document.getElementById('notifications-empty-state'),
  notificationsEmptyText: document.getElementById('notifications-empty-text'),

  userProfileWrapper: document.getElementById('user-profile-wrapper'),
  userProfileTrigger: document.getElementById('user-profile-trigger'),
  userProfileAvatar: document.getElementById('user-profile-avatar'),
  userProfileName: document.getElementById('user-profile-name'),
  userProfileMenu: document.getElementById('user-profile-menu'),
  profileMenuName: document.getElementById('profile-menu-name'),
  profileMenuDepartment: document.getElementById('profile-menu-department'),
  profileMenuEmail: document.getElementById('profile-menu-email'),
  prefNotifyReplies: document.getElementById('pref-notify-replies'),
  prefNotifyStatus: document.getElementById('pref-notify-status'),
  logoutButton: document.getElementById('logout-button'),

  homeGreeting: document.getElementById('home-greeting'),
  homeNewTicketBtn: document.getElementById('home-new-ticket-btn'),
  quickActionsList: document.getElementById('quick-actions-list'),
  homeActivityList: document.getElementById('home-activity-list'),
  homeActivityEmpty: document.getElementById('home-activity-empty'),
  homeActivityEmptyText: document.getElementById('home-activity-empty-text'),
  supportCoverageList: document.getElementById('support-coverage-list'),
  supportCoverageEmpty: document.getElementById('support-coverage-empty'),
  supportCoverageEmptyText: document.getElementById('support-coverage-empty-text'),

  openCreateTicketBtn: document.getElementById('open-create-ticket-btn'),
  kpiOpen: document.getElementById('kpi-open-count'),
  kpiInProgress: document.getElementById('kpi-in-progress-count'),
  kpiWaiting: document.getElementById('kpi-waiting-count'),
  kpiResolved: document.getElementById('kpi-resolved-count'),
  ticketSearchInput: document.getElementById('ticket-search-input'),
  filterCategory: document.getElementById('filter-category'),
  filterPriority: document.getElementById('filter-priority'),
  moreFiltersBtn: document.getElementById('more-filters-btn'),
  advancedFiltersPanel: document.getElementById('advanced-filters-panel'),
  priorityGuideText: document.getElementById('priority-guide-text'),
  resetFiltersBtn: document.getElementById('reset-filters-btn'),
  statusTabs: document.querySelectorAll('#status-tabs .status-tab'),
  tabCounts: {
    all: document.getElementById('tab-all-count'),
    open: document.getElementById('tab-open-count'),
    'in-progress': document.getElementById('tab-in-progress-count'),
    waiting: document.getElementById('tab-waiting-count'),
    resolved: document.getElementById('tab-resolved-count')
  },
  ticketList: document.getElementById('ticket-list'),
  ticketListEmptyState: document.getElementById('ticket-list-empty-state'),
  ticketListEmptyTitle: document.getElementById('ticket-list-empty-title'),
  ticketListEmptyDescription: document.getElementById('ticket-list-empty-description'),
  emptyCreateTicketBtn: document.getElementById('empty-create-ticket-btn'),
  emptyClearFiltersBtn: document.getElementById('empty-clear-filters-btn'),

  detailPanel: document.getElementById('ticket-detail-panel'),
  detailId: document.getElementById('detail-ticket-id'),
  copyTicketIdBtn: document.getElementById('copy-ticket-id-btn'),
  copyTicketIdLabel: document.getElementById('copy-ticket-id-label'),
  detailStatus: document.getElementById('detail-ticket-status'),
  detailSubject: document.getElementById('detail-ticket-subject'),
  detailMeta: document.getElementById('detail-ticket-meta'),
  closeTicketBtn: document.getElementById('close-ticket-btn'),
  reopenTicketBtn: document.getElementById('reopen-ticket-btn'),
  originalIssueText: document.getElementById('original-issue-text'),
  originalIssueDynamicFields: document.getElementById('original-issue-dynamic-fields'),
  originalIssueAttachments: document.getElementById('original-issue-attachments'),
  ticketThread: document.getElementById('ticket-thread'),
  csatSurveyBox: document.getElementById('csat-survey-box'),
  csatSurveySubtitle: document.getElementById('csat-survey-subtitle'),
  csatSurveyForm: document.getElementById('csat-survey-form'),
  csatCommentTextarea: document.getElementById('csat-comment-textarea'),
  csatSubmittedConfirmation: document.getElementById('csat-submitted-confirmation'),
  replyForm: document.getElementById('ticket-reply-form'),
  replyTextarea: document.getElementById('reply-message-textarea'),
  replyAttachmentsInput: document.getElementById('reply-attachments-input'),
  replyAttachLabel: document.querySelector('#reply-attach-label .attach-trigger__text'),

  techPageSubtitle: document.getElementById('tech-page-subtitle'),
  techOpenCreateTicketBtn: document.getElementById('tech-open-create-ticket-btn'),
  techKpiUnassigned: document.getElementById('tech-kpi-unassigned-count'),
  techKpiMine: document.getElementById('tech-kpi-mine-count'),
  techKpiWaiting: document.getElementById('tech-kpi-waiting-count'),
  techKpiResolved: document.getElementById('tech-kpi-resolved-count'),
  techSearchInput: document.getElementById('tech-ticket-search-input'),
  techFilterCategory: document.getElementById('tech-filter-category'),
  techFilterPriority: document.getElementById('tech-filter-priority'),
  techFilterAssignee: document.getElementById('tech-filter-assignee'),
  techResetFiltersBtn: document.getElementById('tech-reset-filters-btn'),
  techStatusTabs: document.querySelectorAll('#tech-status-tabs .status-tab'),
  techTabCounts: {
    unassigned: document.getElementById('tech-tab-unassigned-count'),
    mine: document.getElementById('tech-tab-mine-count'),
    all: document.getElementById('tech-tab-all-count'),
    resolved: document.getElementById('tech-tab-resolved-count')
  },
  techTicketList: document.getElementById('tech-ticket-list'),
  techEmptyState: document.getElementById('tech-ticket-list-empty-state'),
  techEmptyTitle: document.getElementById('tech-ticket-list-empty-title'),
  techEmptyDescription: document.getElementById('tech-ticket-list-empty-description'),
  techEmptyClearFiltersBtn: document.getElementById('tech-empty-clear-filters-btn'),
  techDetailPanel: document.getElementById('tech-ticket-detail-panel'),
  techDetailId: document.getElementById('tech-detail-ticket-id'),
  techCopyTicketIdBtn: document.getElementById('tech-copy-ticket-id-btn'),
  techCopyTicketIdLabel: document.getElementById('tech-copy-ticket-id-label'),
  techDetailStatus: document.getElementById('tech-detail-ticket-status'),
  techDetailSubject: document.getElementById('tech-detail-ticket-subject'),
  techDetailMeta: document.getElementById('tech-detail-ticket-meta'),
  techClaimTicketBtn: document.getElementById('tech-claim-ticket-btn'),
  techAssignSelect: document.getElementById('tech-assign-select'),
  techStatusSelect: document.getElementById('tech-status-select'),
  techOriginalIssueText: document.getElementById('tech-original-issue-text'),
  techOriginalIssueDynamicFields: document.getElementById('tech-original-issue-dynamic-fields'),
  techOriginalIssueAttachments: document.getElementById('tech-original-issue-attachments'),
  techTicketThread: document.getElementById('tech-ticket-thread'),
  techReplyForm: document.getElementById('tech-ticket-reply-form'),
  techReplyVisibility: document.getElementById('tech-reply-visibility'),
  techReplyTextarea: document.getElementById('tech-reply-message-textarea'),
  techReplyAttachmentsInput: document.getElementById('tech-reply-attachments-input'),
  techSendReplyBtn: document.getElementById('tech-send-reply-btn'),

  // Panel Admin
  adminExportCsvBtn: document.getElementById('admin-export-csv-btn'),
  adminPrintBtn: document.getElementById('admin-print-btn'),
  adminRefreshBtn: document.getElementById('admin-refresh-btn'),
  adminErrorBanner: document.getElementById('admin-error-banner'),
  adminKpiTotal: document.getElementById('admin-kpi-total'),
  adminKpiTotalSub: document.getElementById('admin-kpi-total-sub'),
  adminKpiResolutionRate: document.getElementById('admin-kpi-resolution-rate'),
  adminKpiResolutionBar: document.getElementById('admin-kpi-resolution-bar'),
  adminKpiResolutionSub: document.getElementById('admin-kpi-resolution-sub'),
  adminKpiUnassigned: document.getElementById('admin-kpi-unassigned'),
  adminKpiUnassignedSub: document.getElementById('admin-kpi-unassigned-sub'),
  adminKpiCsat: document.getElementById('admin-kpi-csat'),
  adminKpiCsatSub: document.getElementById('admin-kpi-csat-sub'),
  adminKpiResolutionTime: document.getElementById('admin-kpi-resolution-time'),
  adminTechTableBody: document.getElementById('admin-tech-table-body'),
  adminBreakdownStatus: document.getElementById('admin-breakdown-status'),
  adminBreakdownCategory: document.getElementById('admin-breakdown-category'),
  adminBreakdownPriority: document.getElementById('admin-breakdown-priority'),
  adminBreakdownDepartment: document.getElementById('admin-breakdown-department'),
  adminRecentCsatCount: document.getElementById('admin-recent-csat-count'),
  adminRecentCsatList: document.getElementById('admin-recent-csat-list'),
  adminRecentCsatEmpty: document.getElementById('admin-recent-csat-empty'),
  adminCriticalSection: document.getElementById('admin-critical-section'),
  adminCriticalCount: document.getElementById('admin-critical-count'),
  adminCriticalList: document.getElementById('admin-critical-list'),
  adminCriticalEmpty: document.getElementById('admin-critical-empty'),
  adminAuditSearchInput: document.getElementById('admin-audit-search-input'),
  adminFilterStatus: document.getElementById('admin-filter-status'),
  adminFilterPriority: document.getElementById('admin-filter-priority'),
  adminFilterCategory: document.getElementById('admin-filter-category'),
  adminFilterAssignee: document.getElementById('admin-filter-assignee'),
  adminResetFiltersBtn: document.getElementById('admin-reset-filters-btn'),
  adminAllTicketsList: document.getElementById('admin-all-tickets-list'),
  adminAllTicketsEmpty: document.getElementById('admin-all-tickets-empty'),

  // Modal auditoría directiva
  adminAuditModal: document.getElementById('admin-audit-modal'),
  closeAdminAuditBtn: document.getElementById('close-admin-audit-btn'),
  adminAuditModalId: document.getElementById('admin-audit-modal-id'),
  adminAuditModalStatus: document.getElementById('admin-audit-modal-status'),
  adminAuditModalTitle: document.getElementById('admin-audit-modal-title'),
  adminAuditModalMeta: document.getElementById('admin-audit-modal-meta'),
  adminAuditDescription: document.getElementById('admin-audit-description'),
  adminAuditDynamicFields: document.getElementById('admin-audit-dynamic-fields'),
  adminAuditAttachments: document.getElementById('admin-audit-attachments'),
  adminAuditExtraInfo: document.getElementById('admin-audit-extra-info'),
  adminAuditThread: document.getElementById('admin-audit-thread'),
  adminAuditNoteForm: document.getElementById('admin-audit-note-form'),
  adminAuditNoteTextarea: document.getElementById('admin-audit-note-textarea'),
  adminAuditNoteFeedback: document.getElementById('admin-audit-note-feedback'),
  adminAuditNoteSubmitBtn: document.getElementById('admin-audit-note-submit-btn'),
  adminAuditDeleteBtn: document.getElementById('admin-audit-delete-btn'),

  // Centro de Ayuda y modales
  helpNewTicketBtn: document.getElementById('help-new-ticket-btn'),
  helpSearchInput: document.getElementById('help-search-input'),
  helpGuidesList: document.getElementById('help-guides-list'),
  helpEmptyState: document.getElementById('help-empty-state'),
  helpEmptyTitle: document.getElementById('help-empty-title'),
  helpEmptyDescription: document.getElementById('help-empty-description'),
  helpGuideModal: document.getElementById('help-guide-modal'),
  closeHelpGuideBtn: document.getElementById('close-help-guide-btn'),
  helpGuideModalTitle: document.getElementById('help-guide-modal-title'),
  helpGuideModalMedia: document.querySelector('#help-guide-modal .help-guide-modal__media'),
  helpGuideModalImage: document.getElementById('help-guide-modal-image'),
  helpGuideModalCategory: document.getElementById('help-guide-modal-category'),
  helpGuideModalSummary: document.getElementById('help-guide-modal-summary'),
  helpGuideModalSteps: document.getElementById('help-guide-modal-steps'),

  createModal: document.getElementById('create-ticket-modal'),
  closeCreateTicketBtn: document.getElementById('close-create-ticket-btn'),
  cancelCreateTicketBtn: document.getElementById('cancel-create-ticket-btn'),
  createTicketForm: document.getElementById('create-ticket-form'),
  newCategorySelect: document.getElementById('new-ticket-category'),
  newPrioritySelect: document.getElementById('new-ticket-priority'),
  newPriorityHint: document.getElementById('new-ticket-priority-hint'),
  newSubjectInput: document.getElementById('new-ticket-subject'),
  dynamicFieldsContainer: document.getElementById('dynamic-fields-container'),
  newDescriptionTextarea: document.getElementById('new-ticket-description'),
  newAttachmentsInput: document.getElementById('new-ticket-attachments'),

  mobileNavCreateTicket: document.getElementById('mobile-nav-crear-ticket'),
  mobileNavNotifications: document.getElementById('mobile-nav-notificaciones')
};

// ============================================================================
// 5. UTILIDADES
// ============================================================================

function normalizeText(value = '') {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function clampPercent(value) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : 0;
}

function formatFileSize(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatIsoDateTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return String(isoString);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} - ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getCategoryLabel(categoryKey) {
  return CATEGORY_CONFIG[categoryKey]?.label || 'General';
}

function getPriorityLabel(priorityKey) {
  return PRIORITY_CONFIG[priorityKey]?.label || 'Media';
}

function getActiveTechnician() {
  const techList = Object.values(state.technicians);
  return (
    state.technicians[state.activeTechnicianId] ||
    techList[0] || { id: 'tech-ana', name: 'Soporte TIC', department: 'Soporte TIC', email: 'soporte@empresa.com', avatar: 'assets/avatar-ana.jpg', specialties: [] }
  );
}

function getTechnicianLabel(techId) {
  if (!techId) return 'Sin asignar';
  return state.technicians[techId]?.name || 'Sin asignar';
}

function getInitials(fullName = '') {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function createAvatarElement(name, src, sizeClass = '') {
  const wrapper = document.createElement('span');
  wrapper.className = `avatar-slot ${sizeClass}`.trim();
  wrapper.setAttribute('aria-hidden', 'true');
  const initialsSpan = document.createElement('span');
  initialsSpan.className = 'avatar-slot__initials';
  initialsSpan.textContent = getInitials(name);
  const img = document.createElement('img');
  img.className = 'avatar-slot__img';
  img.alt = '';
  img.hidden = true;
  img.addEventListener('error', () => { img.hidden = true; });
  img.addEventListener('load', () => { img.hidden = false; });
  if (src) img.src = src;
  wrapper.append(initialsSpan, img);
  return wrapper;
}

function fillSelectWithOptions(selectEl, defaultLabel, entries, includeUnassigned = false) {
  if (!selectEl) return;
  selectEl.innerHTML = '';
  if (defaultLabel !== null) {
    const defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = defaultLabel;
    selectEl.appendChild(defOpt);
  }
  if (includeUnassigned) {
    const unOpt = document.createElement('option');
    unOpt.value = 'unassigned';
    unOpt.textContent = 'Sin asignar';
    selectEl.appendChild(unOpt);
  }
  entries.forEach(([value, label]) => {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    selectEl.appendChild(opt);
  });
}

function computeTicketResolutionHours(ticket) {
  if (!ticket || ticket.status !== 'resolved' || !ticket.createdAt || !ticket.resolvedAt) return '';
  const createdMs = Date.parse(ticket.createdAt);
  const resolvedMs = Date.parse(ticket.resolvedAt);
  if (!Number.isFinite(createdMs) || !Number.isFinite(resolvedMs) || resolvedMs < createdMs) return '';
  return String(Math.round(((resolvedMs - createdMs) / (1000 * 60 * 60)) * 10) / 10);
}

// ============================================================================
// 5B. AUTENTICACIÓN (LOGIN Y CIERRE DE SESIÓN)
// ============================================================================

function setLoginError(message) {
  if (!dom.loginErrorBanner) return;
  dom.loginErrorBanner.textContent = message || '';
  dom.loginErrorBanner.hidden = !message;
}

function applyAuthScreenVisibility() {
  const loggedIn = Boolean(state.isAuthenticated);
  const headerEl = document.getElementById('site-header');
  const mainEl = document.getElementById('main-content');
  const bottomNavEl = document.getElementById('mobile-bottom-nav');

  if (dom.loginScreen) dom.loginScreen.hidden = loggedIn;
  if (headerEl) headerEl.hidden = !loggedIn;
  if (mainEl) mainEl.hidden = !loggedIn;
  if (bottomNavEl) bottomNavEl.hidden = !loggedIn;

  if (!loggedIn) {
    closeHeaderPopovers();
    setLoginError('');
    dom.loginEmailInput?.focus();
  }
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  setLoginError('');

  const email = dom.loginEmailInput?.value.trim() || '';
  const password = dom.loginPasswordInput?.value || '';

  if (!email || !password) {
    setLoginError('Introduce tu correo corporativo y contraseña.');
    return;
  }

  if (dom.loginSubmitBtn) dom.loginSubmitBtn.disabled = true;
  try {
    const res = await fetch('/api/session/login', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setLoginError(data.error || 'Correo o contraseña incorrectos.');
      return;
    }

    const sessionPayload = {
      role: data.role,
      activeTechnicianId: data.activeTechnicianId || 'tech-ana',
      profile: data.profile || null
    };

    state.authenticatedSession = sessionPayload;
    state.isAuthenticated = true;
    saveSessionToStorage(sessionPayload);

    if (dom.loginPasswordInput) dom.loginPasswordInput.value = '';
    applyAuthScreenVisibility();
    await loadAuthenticatedWorkspace();
  } catch {
    setLoginError('No se pudo conectar con el servidor para iniciar sesión.');
  } finally {
    if (dom.loginSubmitBtn) dom.loginSubmitBtn.disabled = false;
  }
}

function handleLogoutSimulation() {
  closeHeaderPopovers();
  clearSavedSession();
  state.authenticatedSession = null;
  state.isAuthenticated = false;
  if (dom.loginForm) dom.loginForm.reset();
  applyAuthScreenVisibility();
}

// ============================================================================
// 6. NAVEGACIÓN POR ROL, CATÁLOGOS, PERFIL Y NOTIFICACIONES
// ============================================================================

function applyRoleNavigationVisibility() {
  const isTech = state.sessionRole === 'technician';
  const isAdmin = state.sessionRole === 'admin';

  // Ocultar "Mis Tickets" para Admin y Técnico TIC; ocultar creación rápida para Admin
  const hideTicketsTab = isAdmin || isTech;
  if (dom.desktopNavTicketsItem) dom.desktopNavTicketsItem.hidden = hideTicketsTab;
  if (dom.mobileNavTicketsItem) dom.mobileNavTicketsItem.hidden = hideTicketsTab;
  if (dom.mobileNavCreateItem) dom.mobileNavCreateItem.hidden = isAdmin;
  if (dom.homeNewTicketBtn) dom.homeNewTicketBtn.hidden = isAdmin;
  if (dom.helpNewTicketBtn) dom.helpNewTicketBtn.hidden = isAdmin;

  if (dom.desktopNavTechItem) dom.desktopNavTechItem.hidden = !isTech;
  if (dom.mobileNavTechItem) dom.mobileNavTechItem.hidden = !isTech;
  if (dom.desktopNavAdminItem) dom.desktopNavAdminItem.hidden = !isAdmin;
  if (dom.mobileNavAdminItem) dom.mobileNavAdminItem.hidden = !isAdmin;
}

function populateSelectCatalogs() {
  const catEntries = Object.entries(CATEGORY_CONFIG).map(([k, v]) => [k, v.label]);
  const prioEntries = Object.entries(PRIORITY_CONFIG).map(([k, v]) => [k, v.label]);
  const techEntries = Object.values(state.technicians).map((t) => [t.id, t.name]);

  fillSelectWithOptions(dom.filterCategory, 'Categoría', catEntries);
  fillSelectWithOptions(dom.newCategorySelect, 'Selecciona una categoría...', catEntries);
  fillSelectWithOptions(dom.filterPriority, 'Prioridad', prioEntries);
  fillSelectWithOptions(dom.newPrioritySelect, 'Selecciona prioridad...', prioEntries);
  fillSelectWithOptions(dom.techFilterCategory, 'Categoría', catEntries);
  fillSelectWithOptions(dom.techFilterPriority, 'Prioridad', prioEntries);
  fillSelectWithOptions(dom.techFilterAssignee, 'Asignación', techEntries, true);
  fillSelectWithOptions(dom.techAssignSelect, 'Sin asignar', techEntries);

  // Filtros combinables del Panel Admin
  fillSelectWithOptions(dom.adminFilterPriority, 'Prioridad', prioEntries);
  fillSelectWithOptions(dom.adminFilterCategory, 'Categoría', catEntries);
  fillSelectWithOptions(dom.adminFilterAssignee, 'Técnico', techEntries, true);

  if (dom.priorityGuideText) {
    dom.priorityGuideText.textContent =
      'Criterio de prioridad: Alta (bloqueo crítico), Media (dificultad con alternativa) y Baja (consulta o mejora sin urgencia).';
  }
}

function renderUserProfile() {
  const { name, department, email, avatar, preferences } = state.user;
  if (dom.userProfileName) dom.userProfileName.textContent = name;
  if (dom.userProfileTrigger) {
    const currentSlot = dom.userProfileTrigger.querySelector('.avatar-slot');
    const newSlot = createAvatarElement(name, avatar);
    if (currentSlot) currentSlot.replaceWith(newSlot);
    else if (dom.userProfileAvatar) dom.userProfileAvatar.replaceWith(newSlot);
    dom.userProfileAvatar = newSlot.querySelector('.avatar-slot__img');
  }
  if (dom.profileMenuName) dom.profileMenuName.textContent = name;
  if (dom.profileMenuDepartment) dom.profileMenuDepartment.textContent = department;
  if (dom.profileMenuEmail) dom.profileMenuEmail.textContent = email;
  if (dom.prefNotifyReplies) dom.prefNotifyReplies.checked = Boolean(preferences?.notifyReplies);
  if (dom.prefNotifyStatus) dom.prefNotifyStatus.checked = Boolean(preferences?.notifyStatus);
}

function renderNotifications() {
  const unreadCount = state.notifications.filter((n) => !n.read).length;
  if (dom.notificationsBadge) {
    dom.notificationsBadge.textContent = String(unreadCount);
    dom.notificationsBadge.hidden = unreadCount === 0;
  }
  if (dom.notificationsButton) {
    dom.notificationsButton.setAttribute(
      'aria-label',
      unreadCount > 0 ? `Notificaciones, ${unreadCount} sin leer` : 'Notificaciones'
    );
  }
  if (!dom.notificationsList || !dom.notificationsEmptyState) return;
  dom.notificationsList.innerHTML = '';

  if (state.notifications.length === 0) {
    dom.notificationsEmptyState.hidden = false;
    if (dom.notificationsEmptyText) {
      dom.notificationsEmptyText.textContent = 'No tienes notificaciones pendientes.';
    }
    return;
  }

  dom.notificationsEmptyState.hidden = true;
  state.notifications.forEach((notif) => {
    const item = document.createElement('article');
    item.className = `notification-item${notif.read ? '' : ' notification-item--unread'}`;
    item.style.cursor = 'pointer';
    const title = document.createElement('p');
    title.className = 'notification-item__title';
    title.textContent = notif.title;
    const meta = document.createElement('p');
    meta.className = 'notification-item__meta';
    meta.textContent = `${notif.time} • Pulsa para ver el ticket`;
    item.append(title, meta);

    item.addEventListener('click', () => {
      notif.read = true;
      closeHeaderPopovers();
      if (state.sessionRole === 'admin') {
        switchView('admin');
        if (notif.ticketId) openAdminAuditModal(notif.ticketId);
      } else if (state.sessionRole === 'technician') {
        switchView('technician');
        if (notif.ticketId && state.tickets.some((t) => t.id === notif.ticketId)) {
          resetTechFilters();
          selectTechTicket(notif.ticketId);
        }
      } else {
        switchView('tickets');
        if (notif.ticketId && state.tickets.some((t) => t.id === notif.ticketId)) {
          resetUserFilters();
          selectTicket(notif.ticketId);
        }
      }
      renderNotifications();
      renderHomeView();
    });
    dom.notificationsList.appendChild(item);
  });
}

// ============================================================================
// 7. NAVEGACIÓN ENTRE VISTAS, INICIO Y CENTRO DE AYUDA
// ============================================================================

function switchView(viewName, options = {}) {
  const { skipAdminFetch = false } = options;
  if (viewName === 'admin' && state.sessionRole !== 'admin') {
    viewName = state.sessionRole === 'technician' ? 'technician' : 'tickets';
  }
  if (viewName === 'technician' && state.sessionRole !== 'technician') {
    viewName = state.sessionRole === 'admin' ? 'admin' : 'tickets';
  }
  if (viewName === 'tickets' && state.sessionRole === 'admin') {
    viewName = 'admin';
  }
  if (viewName === 'tickets' && state.sessionRole === 'technician') {
    viewName = 'technician';
  }

  state.activeView = viewName;
  if (dom.homeSection) dom.homeSection.hidden = viewName !== 'home';
  if (dom.ticketsView) dom.ticketsView.hidden = viewName !== 'tickets';
  if (dom.technicianView) dom.technicianView.hidden = viewName !== 'technician';
  if (dom.adminView) dom.adminView.hidden = viewName !== 'admin';
  if (dom.helpCenterSection) dom.helpCenterSection.hidden = viewName !== 'help';

  dom.desktopNavLinks.forEach((link) => {
    const isCurrent = link.dataset.view === viewName;
    link.classList.toggle('main-nav__link--active', isCurrent);
    if (isCurrent) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  dom.mobileNavLinks.forEach((link) => {
    if (!link.dataset.view) return;
    const isCurrent = link.dataset.view === viewName;
    link.classList.toggle('bottom-nav__link--active', isCurrent);
    if (isCurrent) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  if (viewName === 'home') renderHomeView();
  if (viewName === 'help') renderHelpCenter();
  if (viewName === 'technician') renderTechWorkspace();
  if (viewName === 'admin' && !skipAdminFetch) refreshAndRenderAdminDashboard();
}

function renderHomeView() {
  if (dom.homeGreeting) {
    if (state.sessionRole === 'admin') {
      const total = state.tickets.length;
      const resolved = state.tickets.filter((t) => t.status === 'resolved').length;
      const unassigned = state.tickets.filter((t) => !t.assignedTo && t.status !== 'resolved').length;
      const pct = total > 0 ? Math.round((resolved / total) * 1000) / 10 : 0;
      dom.homeGreeting.textContent = `Hola, ${state.user.name}. Progreso global: ${pct}% resuelto (${resolved}/${total}) • ${unassigned} ticket(s) sin asignar.`;
    } else if (state.sessionRole === 'technician') {
      const unassignedCount = state.tickets.filter((t) => !t.assignedTo && t.status !== 'resolved').length;
      const mineCount = state.tickets.filter(
        (t) => t.assignedTo === state.activeTechnicianId && (t.status === 'open' || t.status === 'in-progress')
      ).length;
      dom.homeGreeting.textContent = `Hola, ${state.user.name}. Hay ${unassignedCount} ticket(s) sin asignar y ${mineCount} asignado(s) en curso.`;
    } else {
      const myTickets = getOwnUserTickets();
      const waitingCount = myTickets.filter((t) => t.status === 'waiting').length;
      const openCount = myTickets.filter((t) => t.status === 'open' || t.status === 'in-progress').length;
      dom.homeGreeting.textContent = `Hola, ${state.user.name}. Tienes ${openCount} incidencia(s) activa(s) y ${waitingCount} esperando tu respuesta.`;
    }
  }

  if (dom.quickActionsList) {
    dom.quickActionsList.innerHTML = '';
    let actions;
    if (state.sessionRole === 'admin') {
      actions = [
        { label: 'Abrir Panel Admin', hint: 'KPIs globales, balanceo de carga TIC y métricas en tiempo real.', onClick: () => switchView('admin') },
        {
          label: 'Revisar alertas críticas y SLA',
          hint: 'Accede directamente a incidencias de prioridad alta o con SLA excedido.',
          onClick: () => {
            switchView('admin');
            setTimeout(() => dom.adminCriticalSection?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
          }
        },
        { label: 'Consultar guías en el Centro de Ayuda', hint: 'Revisa las guías rápidas publicadas para los empleados.', onClick: () => switchView('help') }
      ];
    } else if (state.sessionRole === 'technician') {
      actions = [
        { label: 'Ir a la Bandeja de Soporte TIC', hint: 'Revisa tickets sin asignar, tus asignaciones y estados.', onClick: () => switchView('technician') },
        {
          label: 'Ver tickets sin asignar',
          hint: 'Filtra directamente las incidencias pendientes de tomar.',
          onClick: () => { state.techActiveQueue = 'unassigned'; switchView('technician'); renderTechWorkspace(); }
        },
        { label: 'Consultar guías en el Centro de Ayuda', hint: 'Revisa las guías rápidas publicadas para el equipo.', onClick: () => switchView('help') }
      ];
    } else {
      actions = [
        { label: 'Registrar una nueva incidencia', hint: 'Abre el formulario guiado con campos dinámicos.', onClick: () => openCreateModal() },
        {
          label: 'Revisar tickets esperando mi respuesta',
          hint: 'Filtra las incidencias donde soporte solicitó datos.',
          onClick: () => { state.activeTab = 'waiting'; switchView('tickets'); renderActiveTab(); renderTicketList(); }
        },
        { label: 'Consultar guías en el Centro de Ayuda', hint: 'Soluciones rápidas sobre VPN, ERP, accesos e inventario.', onClick: () => switchView('help') }
      ];
    }

    actions.forEach((act) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ticket-card';
      btn.style.textAlign = 'left';
      const strong = document.createElement('strong');
      strong.className = 'ticket-card__title';
      strong.style.display = 'block';
      strong.textContent = act.label;
      const meta = document.createElement('span');
      meta.className = 'ticket-card__meta';
      meta.textContent = act.hint;
      btn.append(strong, meta);
      btn.addEventListener('click', act.onClick);
      dom.quickActionsList.appendChild(btn);
    });
  }

  if (dom.homeActivityList && dom.homeActivityEmpty) {
    dom.homeActivityList.innerHTML = '';
    if (state.notifications.length === 0) {
      dom.homeActivityEmpty.hidden = false;
      if (dom.homeActivityEmptyText) dom.homeActivityEmptyText.textContent = 'Todavía no hay movimientos recientes.';
    } else {
      dom.homeActivityEmpty.hidden = true;
      state.notifications.slice(0, 4).forEach((notif) => {
        const card = document.createElement('div');
        card.className = 'ticket-card';
        card.style.cursor = 'pointer';
        const pTitle = document.createElement('p');
        pTitle.className = 'ticket-card__title';
        pTitle.textContent = notif.title;
        const pTime = document.createElement('p');
        pTime.className = 'ticket-card__meta';
        pTime.textContent = notif.time;
        card.append(pTitle, pTime);
        card.addEventListener('click', () => {
          notif.read = true;
          renderNotifications();
          if (state.sessionRole === 'admin') {
            switchView('admin');
            if (notif.ticketId) openAdminAuditModal(notif.ticketId);
          } else if (state.sessionRole === 'technician') {
            switchView('technician');
            if (notif.ticketId) selectTechTicket(notif.ticketId);
          } else {
            switchView('tickets');
            if (notif.ticketId) selectTicket(notif.ticketId);
          }
        });
        dom.homeActivityList.appendChild(card);
      });
    }
  }

  if (dom.supportCoverageList && dom.supportCoverageEmpty) {
    dom.supportCoverageList.innerHTML = '';
    const entries = Object.entries(CATEGORY_CONFIG);
    dom.supportCoverageEmpty.hidden = entries.length > 0;
    entries.forEach(([, cfg]) => {
      const row = document.createElement('div');
      row.className = 'ticket-card';
      const header = document.createElement('div');
      header.className = 'ticket-card__header';
      const strong = document.createElement('strong');
      strong.className = 'ticket-card__title';
      strong.textContent = cfg.label;
      const badge = document.createElement('span');
      badge.className = 'status-badge status-badge--open';
      badge.textContent = cfg.coverageSchedule;
      header.append(strong, badge);
      const statusP = document.createElement('p');
      statusP.className = 'ticket-card__meta';
      statusP.textContent = cfg.coverageStatus;
      row.append(header, statusP);
      dom.supportCoverageList.appendChild(row);
    });
  }
}

function openHelpGuideModal(guide) {
  if (!dom.helpGuideModal || !guide) return;
  if (dom.helpGuideModalTitle) dom.helpGuideModalTitle.textContent = guide.title;
  if (dom.helpGuideModalCategory) {
    dom.helpGuideModalCategory.className = 'status-badge status-badge--open';
    dom.helpGuideModalCategory.textContent = getCategoryLabel(guide.category);
  }
  if (dom.helpGuideModalSummary) dom.helpGuideModalSummary.textContent = guide.summary;
  if (dom.helpGuideModalSteps) {
    dom.helpGuideModalSteps.innerHTML = '';
    (guide.steps || []).forEach((stepText) => {
      const li = document.createElement('li');
      li.textContent = stepText;
      dom.helpGuideModalSteps.appendChild(li);
    });
  }
  if (dom.helpGuideModalImage && dom.helpGuideModalMedia) {
    if (guide.image) {
      dom.helpGuideModalMedia.hidden = false;
      dom.helpGuideModalImage.alt = guide.title;
      dom.helpGuideModalImage.onerror = () => { if (dom.helpGuideModalMedia) dom.helpGuideModalMedia.hidden = true; };
      dom.helpGuideModalImage.src = guide.image;
    } else {
      dom.helpGuideModalMedia.hidden = true;
      dom.helpGuideModalImage.removeAttribute('src');
      dom.helpGuideModalImage.alt = '';
    }
  }
  dom.helpGuideModal.classList.add('is-open');
  dom.helpGuideModal.setAttribute('aria-hidden', 'false');
  dom.closeHelpGuideBtn?.focus();
}

function closeHelpGuideModal() {
  if (!dom.helpGuideModal) return;
  dom.helpGuideModal.classList.remove('is-open');
  dom.helpGuideModal.setAttribute('aria-hidden', 'true');
}

function renderHelpCenter() {
  if (!dom.helpGuidesList || !dom.helpEmptyState) return;
  const query = normalizeText(state.helpSearchQuery);
  const filteredGuides = state.guides.filter((g) => {
    if (!query) return true;
    const stepsText = Array.isArray(g.steps) ? g.steps.join(' ') : '';
    return normalizeText(`${g.title} ${g.summary} ${stepsText} ${getCategoryLabel(g.category)}`).includes(query);
  });

  dom.helpGuidesList.innerHTML = '';
  if (filteredGuides.length === 0) {
    dom.helpEmptyState.hidden = false;
    if (dom.helpEmptyTitle) dom.helpEmptyTitle.textContent = 'No encontramos guías para esa búsqueda';
    if (dom.helpEmptyDescription) dom.helpEmptyDescription.textContent = 'Prueba con otras palabras clave.';
    return;
  }
  dom.helpEmptyState.hidden = true;
  filteredGuides.forEach((guide) => {
    const card = document.createElement('article');
    card.className = 'help-guide-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `Leer guía: ${guide.title}`);
    const badge = document.createElement('span');
    badge.className = 'status-badge status-badge--open';
    badge.textContent = getCategoryLabel(guide.category);
    const title = document.createElement('h2');
    title.className = 'help-guide-card__title';
    title.textContent = guide.title;
    const text = document.createElement('p');
    text.className = 'help-guide-card__text';
    text.textContent = guide.summary;
    card.append(badge, title, text);
    card.addEventListener('click', () => openHelpGuideModal(guide));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openHelpGuideModal(guide); }
    });
    dom.helpGuidesList.appendChild(card);
  });
}

// ============================================================================
// 8. POPOVERS DE CABECERA
// ============================================================================

function closeHeaderPopovers() {
  if (dom.notificationsPopover) dom.notificationsPopover.hidden = true;
  if (dom.notificationsButton) dom.notificationsButton.setAttribute('aria-expanded', 'false');
  if (dom.userProfileMenu) dom.userProfileMenu.hidden = true;
  if (dom.userProfileTrigger) dom.userProfileTrigger.setAttribute('aria-expanded', 'false');
}

function toggleNotificationsPopover() {
  if (!dom.notificationsPopover || !dom.notificationsButton) return;
  const willOpen = dom.notificationsPopover.hidden;
  closeHeaderPopovers();
  if (willOpen) {
    dom.notificationsPopover.hidden = false;
    dom.notificationsButton.setAttribute('aria-expanded', 'true');
  }
}

function toggleProfileMenu() {
  if (!dom.userProfileMenu || !dom.userProfileTrigger) return;
  const willOpen = dom.userProfileMenu.hidden;
  closeHeaderPopovers();
  if (willOpen) {
    dom.userProfileMenu.hidden = false;
    dom.userProfileTrigger.setAttribute('aria-expanded', 'true');
  }
}

// ============================================================================
// 9. LISTADO Y FILTROS (USUARIO FINAL)
// ============================================================================

function isTicketOwnedByActiveUser(ticket) {
  const myEmail = normalizeText(state.user?.email || '');
  const myName = normalizeText(state.user?.name || '');
  const ticketEmail = normalizeText(ticket?.requesterEmail || '');
  const ticketName = normalizeText(ticket?.requesterName || '');

  if (myEmail && ticketEmail === myEmail) return true;
  if (myName && ticketName === myName) return true;
  return false;
}

function getOwnUserTickets() {
  if (state.sessionRole !== 'user') return state.tickets;
  return state.tickets.filter((ticket) => isTicketOwnedByActiveUser(ticket));
}

function syncFilterInputs() {
  if (dom.ticketSearchInput) dom.ticketSearchInput.value = state.searchQuery;
  if (dom.globalSearchInput) dom.globalSearchInput.value = state.searchQuery;
  if (dom.filterCategory) dom.filterCategory.value = state.categoryFilter;
  if (dom.filterPriority) dom.filterPriority.value = state.priorityFilter;
}

function resetUserFilters() {
  state.activeTab = 'all';
  state.searchQuery = '';
  state.categoryFilter = '';
  state.priorityFilter = '';
  syncFilterInputs();
  renderActiveTab();
  renderTicketList();
}

function getFilteredTickets() {
  const queryNorm = normalizeText(state.searchQuery);
  const baseTickets = getOwnUserTickets();
  return baseTickets.filter((ticket) => {
    if (state.activeTab !== 'all' && ticket.status !== state.activeTab) return false;
    if (state.categoryFilter && ticket.category !== state.categoryFilter) return false;
    if (state.priorityFilter && ticket.priority !== state.priorityFilter) return false;
    if (queryNorm) {
      const lastMessage = ticket.messages?.length ? ticket.messages[ticket.messages.length - 1].text : '';
      const haystack = normalizeText(
        [ticket.id, ticket.subject, ticket.category, getCategoryLabel(ticket.category), ticket.description, lastMessage].join(' ')
      );
      if (!haystack.includes(queryNorm)) return false;
    }
    return true;
  });
}

function renderKPIsAndCounts() {
  const baseTickets = getOwnUserTickets();
  const counts = { all: baseTickets.length, open: 0, 'in-progress': 0, waiting: 0, resolved: 0 };
  baseTickets.forEach((ticket) => {
    if (Object.prototype.hasOwnProperty.call(counts, ticket.status)) counts[ticket.status] += 1;
  });
  if (dom.kpiOpen) dom.kpiOpen.textContent = String(counts.open);
  if (dom.kpiInProgress) dom.kpiInProgress.textContent = String(counts['in-progress']);
  if (dom.kpiWaiting) dom.kpiWaiting.textContent = String(counts.waiting);
  if (dom.kpiResolved) dom.kpiResolved.textContent = String(counts.resolved);
  Object.entries(counts).forEach(([key, val]) => {
    if (dom.tabCounts[key]) dom.tabCounts[key].textContent = `(${val})`;
  });
}

function renderActiveTab() {
  dom.statusTabs.forEach((tab) => {
    const isActive = tab.dataset.status === state.activeTab;
    tab.classList.toggle('status-tab--active', isActive);
    tab.setAttribute('aria-selected', String(isActive));
  });
}

function renderTicketList() {
  if (!dom.ticketList) return;
  const filtered = getFilteredTickets();
  if (filtered.length > 0 && !filtered.some((t) => t.id === state.selectedTicketId)) {
    state.selectedTicketId = filtered[0].id;
  } else if (filtered.length === 0) {
    state.selectedTicketId = null;
  }
  dom.ticketList.innerHTML = '';

  if (filtered.length === 0) {
    if (dom.ticketListEmptyState) {
      dom.ticketListEmptyState.hidden = false;
      const hasAnyTickets = getOwnUserTickets().length > 0;
      if (dom.ticketListEmptyTitle) {
        dom.ticketListEmptyTitle.textContent = hasAnyTickets
          ? 'Ningún ticket coincide con los filtros actuales'
          : 'Todavía no has registrado ninguna incidencia';
      }
      if (dom.ticketListEmptyDescription) {
        dom.ticketListEmptyDescription.textContent = hasAnyTickets
          ? 'Prueba a restablecer los filtros o cambiar de pestaña.'
          : 'Pulsa "Nuevo Ticket" para reportar una incidencia.';
      }
      if (dom.emptyClearFiltersBtn) dom.emptyClearFiltersBtn.hidden = !hasAnyTickets;
    }
    renderTicketDetail(null);
    return;
  }

  if (dom.ticketListEmptyState) dom.ticketListEmptyState.hidden = true;
  filtered.forEach((ticket) => {
    const statusInfo = STATUS_META[ticket.status] || STATUS_META.open;
    const isSelected = ticket.id === state.selectedTicketId;
    const isExpandedMobile = state.expandedMobileCards.has(ticket.id);
    const publicMessages = (ticket.messages || []).filter((m) => m.visibility !== 'internal');
    const lastMessage = publicMessages.length > 0 ? publicMessages[publicMessages.length - 1] : null;

    const card = document.createElement('article');
    card.id = `ticket-card-${ticket.id}`;
    card.className = `ticket-card${isSelected ? ' ticket-card--selected' : ''}`;
    card.dataset.ticketId = ticket.id;
    card.style.cursor = 'pointer';

    const header = document.createElement('div');
    header.className = 'ticket-card__header';
    const idSpan = document.createElement('span');
    idSpan.className = 'ticket-card__id';
    idSpan.textContent = ticket.id;
    const badge = document.createElement('span');
    badge.className = `status-badge ${statusInfo.badgeClass}`;
    badge.textContent = statusInfo.label;
    header.append(idSpan, badge);

    const title = document.createElement('h3');
    title.className = 'ticket-card__title';
    title.textContent = ticket.subject;
    const meta = document.createElement('p');
    meta.className = 'ticket-card__meta';
    meta.textContent = `${getCategoryLabel(ticket.category)} • Prioridad ${getPriorityLabel(ticket.priority)}`;
    card.append(header, title, meta);

    if (lastMessage) {
      const mobileSummary = document.createElement('div');
      mobileSummary.className = 'ticket-card__mobile-summary';
      const replyP = document.createElement('p');
      replyP.className = 'ticket-card__last-reply';
      const strong = document.createElement('strong');
      strong.textContent = `Última respuesta de ${lastMessage.author}: `;
      const snippet = lastMessage.text.length > 54 ? `${lastMessage.text.slice(0, 54).trim()}...` : lastMessage.text;
      replyP.append(strong, document.createTextNode(`“${snippet}”`));
      const timeSpan = document.createElement('span');
      timeSpan.className = 'ticket-card__time';
      timeSpan.textContent = lastMessage.time;
      mobileSummary.append(replyP, timeSpan);
      card.appendChild(mobileSummary);
    }

    const mobileActions = document.createElement('div');
    mobileActions.className = 'ticket-card__mobile-actions';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'ticket-card__toggle-btn';
    toggleBtn.setAttribute('aria-expanded', String(isExpandedMobile));
    toggleBtn.setAttribute('aria-controls', `mobile-preview-${ticket.id}`);
    toggleBtn.textContent = isExpandedMobile ? 'Ocultar detalles' : 'Ver detalles';
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      selectTicket(ticket.id, { toggleMobilePreview: true });
    });
    mobileActions.appendChild(toggleBtn);
    card.appendChild(mobileActions);

    const mobilePreview = document.createElement('div');
    mobilePreview.id = `mobile-preview-${ticket.id}`;
    mobilePreview.className = 'ticket-card__mobile-preview';
    mobilePreview.hidden = !isExpandedMobile;
    const line1 = document.createElement('p');
    line1.style.margin = '0 0 4px';
    const l1Strong = document.createElement('strong');
    l1Strong.textContent = 'Creado: ';
    line1.append(l1Strong, document.createTextNode(ticket.createdAtLabel || ''));
    const line2 = document.createElement('p');
    line2.style.margin = '0';
    const l2Strong = document.createElement('strong');
    l2Strong.textContent = 'Redacción: ';
    line2.append(l2Strong, document.createTextNode(ticket.description || ''));
    mobilePreview.append(line1, line2);
    card.appendChild(mobilePreview);

    card.addEventListener('click', () => selectTicket(ticket.id, { toggleMobilePreview: false }));
    dom.ticketList.appendChild(card);
  });

  renderTicketDetail(filtered.find((t) => t.id === state.selectedTicketId) || null);
}

// ============================================================================
// 10. DETALLE DEL TICKET, HILO Y CSAT
// ============================================================================

function renderDynamicFieldsList(container, dynamicFields) {
  if (!container) return;
  container.innerHTML = '';
  const entries = Object.entries(dynamicFields || {}).filter(([, val]) => Boolean(val));
  if (entries.length === 0) { container.hidden = true; return; }
  container.hidden = false;
  entries.forEach(([key, val]) => {
    const wrapper = document.createElement('div');
    const dt = document.createElement('dt');
    dt.style.fontWeight = '600';
    dt.textContent = FIELD_LABELS[key] || key;
    const dd = document.createElement('dd');
    dd.style.margin = '0';
    dd.textContent = String(val);
    wrapper.append(dt, dd);
    container.appendChild(wrapper);
  });
}

function renderAttachmentsList(container, attachments) {
  if (!container) return;
  container.innerHTML = '';
  (attachments || []).forEach((att) => {
    const link = document.createElement('a');
    link.className = 'attachment-link';
    link.href = att.url || '#';
    if (att.url && att.url !== '#') link.setAttribute('download', att.name);
    else link.addEventListener('click', (e) => e.preventDefault());
    const nameSpan = document.createElement('span');
    nameSpan.textContent = att.size ? `📎 ${att.name} (${att.size})` : `📎 ${att.name}`;
    link.appendChild(nameSpan);
    container.appendChild(link);
  });
}

function renderThreadMessages(container, messages, options = {}) {
  if (!container) return;
  const { includeInternal = false } = options;
  container.innerHTML = '';
  const visibleMessages = (messages || []).filter((msg) => (includeInternal ? true : msg.visibility !== 'internal'));
  if (visibleMessages.length === 0) {
    const emptyThread = document.createElement('p');
    emptyThread.className = 'ticket-card__meta';
    emptyThread.textContent = 'Aún no hay respuestas registradas en este ticket.';
    container.appendChild(emptyThread);
    return;
  }

  visibleMessages.forEach((msg) => {
    const isInternal = msg.visibility === 'internal';
    const msgArticle = document.createElement('article');
    msgArticle.className = `thread-message thread-message--${msg.role || 'agent'}${isInternal ? ' thread-message--internal' : ''}`;
    const avatar = createAvatarElement(msg.author, msg.avatar || state.user.avatar, 'avatar-slot--thread');
    const content = document.createElement('div');
    content.className = 'thread-message__content';
    const header = document.createElement('header');
    header.className = 'thread-message__header';
    const authorWrap = document.createElement('div');
    authorWrap.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;';
    const author = document.createElement('strong');
    author.className = 'thread-message__author';
    author.textContent = msg.author;
    authorWrap.appendChild(author);
    if (isInternal) {
      const noteTag = document.createElement('span');
      noteTag.className = 'status-badge status-badge--waiting';
      noteTag.textContent = 'Nota interna';
      authorWrap.appendChild(noteTag);
    }
    const time = document.createElement('time');
    time.className = 'thread-message__time';
    if (msg.datetime) time.dateTime = msg.datetime;
    time.textContent = msg.time;
    header.append(authorWrap, time);

    const bodyText = document.createElement('p');
    bodyText.className = 'thread-message__text';
    bodyText.textContent = msg.text;
    content.append(header, bodyText);

    if (msg.attachments?.length) {
      const attRow = document.createElement('div');
      attRow.className = 'original-issue__attachments';
      msg.attachments.forEach((file) => {
        const chip = document.createElement('span');
        chip.className = 'attachment-link';
        chip.textContent = `📎 ${file.name}${file.size ? ` (${file.size})` : ''}`;
        attRow.appendChild(chip);
      });
      content.appendChild(attRow);
    }
    msgArticle.append(avatar, content);
    container.appendChild(msgArticle);
  });
}

function renderTicketDetail(ticket) {
  if (!dom.detailPanel) return;
  if (!ticket) {
    if (dom.detailId) dom.detailId.textContent = 'Sin selección';
    if (dom.copyTicketIdBtn) dom.copyTicketIdBtn.hidden = true;
    if (dom.detailStatus) { dom.detailStatus.textContent = ''; dom.detailStatus.className = 'status-badge'; }
    if (dom.detailSubject) dom.detailSubject.textContent = 'Selecciona o crea un ticket';
    if (dom.detailMeta) dom.detailMeta.textContent = 'Aquí verás el detalle completo, el historial y la encuesta al cerrarse.';
    if (dom.closeTicketBtn) dom.closeTicketBtn.hidden = true;
    if (dom.reopenTicketBtn) dom.reopenTicketBtn.hidden = true;
    if (dom.originalIssueText) dom.originalIssueText.textContent = 'Aún no hay una incidencia seleccionada.';
    if (dom.originalIssueDynamicFields) dom.originalIssueDynamicFields.innerHTML = '';
    if (dom.originalIssueAttachments) dom.originalIssueAttachments.innerHTML = '';
    if (dom.ticketThread) dom.ticketThread.innerHTML = '';
    if (dom.csatSurveyBox) dom.csatSurveyBox.hidden = true;
    return;
  }

  const statusInfo = STATUS_META[ticket.status] || STATUS_META.open;
  if (dom.detailId) dom.detailId.textContent = ticket.id;
  if (dom.copyTicketIdBtn) dom.copyTicketIdBtn.hidden = false;
  if (dom.copyTicketIdLabel) dom.copyTicketIdLabel.textContent = 'Copiar ID';
  if (dom.detailStatus) { dom.detailStatus.className = `status-badge ${statusInfo.badgeClass}`; dom.detailStatus.textContent = statusInfo.label; }
  if (dom.detailSubject) dom.detailSubject.textContent = ticket.subject;
  if (dom.detailMeta) {
    dom.detailMeta.textContent = `${getCategoryLabel(ticket.category)} • Creado: ${ticket.createdAtLabel} • Prioridad: ${getPriorityLabel(ticket.priority)}`;
  }

  const isResolved = ticket.status === 'resolved';
  if (dom.closeTicketBtn) { dom.closeTicketBtn.hidden = isResolved; dom.closeTicketBtn.disabled = isResolved; }
  if (dom.reopenTicketBtn) { dom.reopenTicketBtn.hidden = !isResolved; dom.reopenTicketBtn.disabled = !isResolved; }
  if (dom.originalIssueText) dom.originalIssueText.textContent = ticket.description;

  renderDynamicFieldsList(dom.originalIssueDynamicFields, ticket.dynamicFields);
  renderAttachmentsList(dom.originalIssueAttachments, ticket.attachments);
  renderThreadMessages(dom.ticketThread, ticket.messages, { includeInternal: false });
  renderCSATBox(ticket);
}

function renderCSATBox(ticket) {
  if (!dom.csatSurveyBox) return;
  if (ticket.status !== 'resolved') { dom.csatSurveyBox.hidden = true; return; }
  dom.csatSurveyBox.hidden = false;
  if (ticket.csat) {
    if (dom.csatSurveyForm) dom.csatSurveyForm.hidden = true;
    if (dom.csatSurveySubtitle) dom.csatSurveySubtitle.textContent = 'Gracias por compartir tu valoración.';
    if (dom.csatSubmittedConfirmation) {
      dom.csatSubmittedConfirmation.hidden = false;
      const resolvedLabel = ticket.csat.resolved === 'yes' ? 'Sí' : ticket.csat.resolved === 'partial' ? 'Parcialmente' : 'No';
      dom.csatSubmittedConfirmation.textContent = `Valoración registrada: ${ticket.csat.rating}/5 • ¿Se resolvió?: ${resolvedLabel}${ticket.csat.comment ? ` • “${ticket.csat.comment}”` : ''}`;
    }
  } else {
    if (dom.csatSurveyForm) { dom.csatSurveyForm.hidden = false; dom.csatSurveyForm.reset(); }
    if (dom.csatSurveySubtitle) dom.csatSurveySubtitle.textContent = 'Tu ticket figura como resuelto. Cuéntanos cómo fue la atención recibida.';
    if (dom.csatSubmittedConfirmation) { dom.csatSubmittedConfirmation.hidden = true; dom.csatSubmittedConfirmation.textContent = ''; }
  }
}

// ============================================================================
// 11. VISTA DE TÉCNICO TIC
// ============================================================================

function syncTechFilterInputs() {
  if (dom.techSearchInput) dom.techSearchInput.value = state.techSearchQuery;
  if (dom.techFilterCategory) dom.techFilterCategory.value = state.techCategoryFilter;
  if (dom.techFilterPriority) dom.techFilterPriority.value = state.techPriorityFilter;
  if (dom.techFilterAssignee) dom.techFilterAssignee.value = state.techAssigneeFilter;
}

function resetTechFilters() {
  state.techActiveQueue = 'all';
  state.techSearchQuery = '';
  state.techCategoryFilter = '';
  state.techPriorityFilter = '';
  state.techAssigneeFilter = '';
  syncTechFilterInputs();
  renderTechActiveQueue();
  renderTechWorkspace();
}

function matchesTechQueue(ticket, queueKey) {
  if (queueKey === 'unassigned') return !ticket.assignedTo && ticket.status !== 'resolved';
  if (queueKey === 'mine') return ticket.assignedTo === state.activeTechnicianId && ticket.status !== 'resolved';
  if (queueKey === 'resolved') return ticket.status === 'resolved';
  return true;
}

function getTechFilteredTickets() {
  const queryNorm = normalizeText(state.techSearchQuery);
  return state.tickets.filter((ticket) => {
    if (!matchesTechQueue(ticket, state.techActiveQueue)) return false;
    if (state.techCategoryFilter && ticket.category !== state.techCategoryFilter) return false;
    if (state.techPriorityFilter && ticket.priority !== state.techPriorityFilter) return false;
    if (state.techAssigneeFilter === 'unassigned' && ticket.assignedTo) return false;
    if (state.techAssigneeFilter && state.techAssigneeFilter !== 'unassigned' && ticket.assignedTo !== state.techAssigneeFilter) return false;
    if (queryNorm) {
      const haystack = normalizeText(
        [
          ticket.id, ticket.subject, ticket.requesterName, ticket.requesterDepartment, ticket.requesterEmail,
          ticket.category, getCategoryLabel(ticket.category), ticket.priority, getPriorityLabel(ticket.priority),
          getTechnicianLabel(ticket.assignedTo), ticket.description
        ].join(' ')
      );
      if (!haystack.includes(queryNorm)) return false;
    }
    return true;
  });
}

function renderTechKPIsAndCounts() {
  if (dom.techKpiUnassigned) dom.techKpiUnassigned.textContent = String(state.tickets.filter((t) => !t.assignedTo && t.status !== 'resolved').length);
  if (dom.techKpiMine) {
    dom.techKpiMine.textContent = String(
      state.tickets.filter((t) => t.assignedTo === state.activeTechnicianId && (t.status === 'open' || t.status === 'in-progress')).length
    );
  }
  if (dom.techKpiWaiting) dom.techKpiWaiting.textContent = String(state.tickets.filter((t) => t.status === 'waiting').length);
  if (dom.techKpiResolved) dom.techKpiResolved.textContent = String(state.tickets.filter((t) => t.status === 'resolved').length);

  if (dom.techTabCounts.unassigned) dom.techTabCounts.unassigned.textContent = `(${state.tickets.filter((t) => matchesTechQueue(t, 'unassigned')).length})`;
  if (dom.techTabCounts.mine) dom.techTabCounts.mine.textContent = `(${state.tickets.filter((t) => matchesTechQueue(t, 'mine')).length})`;
  if (dom.techTabCounts.all) dom.techTabCounts.all.textContent = `(${state.tickets.length})`;
  if (dom.techTabCounts.resolved) dom.techTabCounts.resolved.textContent = `(${state.tickets.filter((t) => matchesTechQueue(t, 'resolved')).length})`;
}

function renderTechActiveQueue() {
  dom.techStatusTabs.forEach((tab) => {
    const isActive = tab.dataset.queue === state.techActiveQueue;
    tab.classList.toggle('status-tab--active', isActive);
    tab.setAttribute('aria-selected', String(isActive));
  });
}

async function selectTechTicket(ticketId) {
  state.techSelectedTicketId = ticketId;
  renderTechWorkspace();
  try {
    const freshTicket = await fetchTicketById(ticketId);
    if (freshTicket && state.techSelectedTicketId === ticketId) renderTechTicketDetail(freshTicket);
  } catch (err) {
    console.error('[TicketJC] Error al consultar detalle del ticket:', err);
  }
}

function renderTechTicketDetail(ticket) {
  if (!dom.techDetailPanel) return;
  const hasTicket = Boolean(ticket);
  if (dom.techClaimTicketBtn) dom.techClaimTicketBtn.disabled = !hasTicket;
  if (dom.techAssignSelect) dom.techAssignSelect.disabled = !hasTicket;
  if (dom.techStatusSelect) dom.techStatusSelect.disabled = !hasTicket;
  if (dom.techSendReplyBtn) dom.techSendReplyBtn.disabled = !hasTicket;

  if (!ticket) {
    if (dom.techDetailId) dom.techDetailId.textContent = 'Sin selección';
    if (dom.techCopyTicketIdBtn) dom.techCopyTicketIdBtn.hidden = true;
    if (dom.techDetailStatus) { dom.techDetailStatus.textContent = ''; dom.techDetailStatus.className = 'status-badge'; }
    if (dom.techDetailSubject) dom.techDetailSubject.textContent = 'Selecciona un ticket de la bandeja';
    if (dom.techDetailMeta) dom.techDetailMeta.textContent = 'Aquí podrás tomar el ticket, reasignarlo, cambiar su estado y responder.';
    if (dom.techAssignSelect) dom.techAssignSelect.value = '';
    if (dom.techStatusSelect) dom.techStatusSelect.value = 'open';
    if (dom.techOriginalIssueText) dom.techOriginalIssueText.textContent = 'Sin incidencia seleccionada.';
    if (dom.techOriginalIssueDynamicFields) dom.techOriginalIssueDynamicFields.innerHTML = '';
    if (dom.techOriginalIssueAttachments) dom.techOriginalIssueAttachments.innerHTML = '';
    if (dom.techTicketThread) dom.techTicketThread.innerHTML = '';
    return;
  }

  const statusInfo = STATUS_META[ticket.status] || STATUS_META.open;
  const requesterInfo = [ticket.requesterName || 'Usuario', ticket.requesterDepartment || '', ticket.requesterEmail || ''].filter(Boolean).join(' • ');
  if (dom.techDetailId) dom.techDetailId.textContent = ticket.id;
  if (dom.techCopyTicketIdBtn) dom.techCopyTicketIdBtn.hidden = false;
  if (dom.techCopyTicketIdLabel) dom.techCopyTicketIdLabel.textContent = 'Copiar ID';
  if (dom.techDetailStatus) { dom.techDetailStatus.className = `status-badge ${statusInfo.badgeClass}`; dom.techDetailStatus.textContent = statusInfo.label; }
  if (dom.techDetailSubject) dom.techDetailSubject.textContent = ticket.subject;
  if (dom.techDetailMeta) {
    dom.techDetailMeta.textContent = `${requesterInfo} • ${getCategoryLabel(ticket.category)} • Prioridad ${getPriorityLabel(ticket.priority)} • Asignado a: ${getTechnicianLabel(ticket.assignedTo)} • Creado: ${ticket.createdAtLabel}`;
  }
  if (dom.techAssignSelect) dom.techAssignSelect.value = ticket.assignedTo || '';
  if (dom.techStatusSelect) dom.techStatusSelect.value = ticket.status;
  if (dom.techOriginalIssueText) dom.techOriginalIssueText.textContent = ticket.description;

  renderDynamicFieldsList(dom.techOriginalIssueDynamicFields, ticket.dynamicFields);
  renderAttachmentsList(dom.techOriginalIssueAttachments, ticket.attachments);
  renderThreadMessages(dom.techTicketThread, ticket.messages, { includeInternal: true });
}

function renderTechWorkspace() {
  const activeTech = getActiveTechnician();
  if (dom.techPageSubtitle) {
    const specLabels = (activeTech.specialties || []).map((k) => getCategoryLabel(k)).join(' y ');
    dom.techPageSubtitle.textContent = `Técnico activo: ${activeTech.name} • Especialidad: ${specLabels || activeTech.department}`;
  }
  renderTechKPIsAndCounts();
  renderTechActiveQueue();
  if (!dom.techTicketList) return;

  const filtered = getTechFilteredTickets();
  if (filtered.length > 0 && !filtered.some((t) => t.id === state.techSelectedTicketId)) {
    state.techSelectedTicketId = filtered[0].id;
  } else if (filtered.length === 0) {
    state.techSelectedTicketId = null;
  }

  dom.techTicketList.innerHTML = '';
  if (filtered.length === 0) {
    if (dom.techEmptyState) {
      dom.techEmptyState.hidden = false;
      if (dom.techEmptyTitle) dom.techEmptyTitle.textContent = 'No hay tickets en esta cola con los filtros actuales';
      if (dom.techEmptyDescription) dom.techEmptyDescription.textContent = 'Prueba a cambiar de cola o restablecer los filtros.';
    }
    renderTechTicketDetail(null);
    return;
  }
  if (dom.techEmptyState) dom.techEmptyState.hidden = true;

  filtered.forEach((ticket) => {
    const statusInfo = STATUS_META[ticket.status] || STATUS_META.open;
    const card = document.createElement('article');
    card.id = `tech-ticket-card-${ticket.id}`;
    card.className = `ticket-card${ticket.id === state.techSelectedTicketId ? ' ticket-card--selected' : ''}`;
    card.dataset.ticketId = ticket.id;
    card.style.cursor = 'pointer';

    const header = document.createElement('div');
    header.className = 'ticket-card__header';
    const idSpan = document.createElement('span');
    idSpan.className = 'ticket-card__id';
    idSpan.textContent = ticket.id;
    const badge = document.createElement('span');
    badge.className = `status-badge ${statusInfo.badgeClass}`;
    badge.textContent = statusInfo.label;
    header.append(idSpan, badge);

    const title = document.createElement('h3');
    title.className = 'ticket-card__title';
    title.textContent = ticket.subject;
    const meta = document.createElement('p');
    meta.className = 'ticket-card__meta';
    const requesterText = ticket.requesterDepartment ? `${ticket.requesterName} (${ticket.requesterDepartment})` : ticket.requesterName || 'Usuario';
    meta.textContent = `${requesterText} • ${getCategoryLabel(ticket.category)} • Prioridad ${getPriorityLabel(ticket.priority)} • ${getTechnicianLabel(ticket.assignedTo)}`;
    card.append(header, title, meta);
    card.addEventListener('click', () => selectTechTicket(ticket.id));
    dom.techTicketList.appendChild(card);
  });

  renderTechTicketDetail(state.tickets.find((t) => t.id === state.techSelectedTicketId) || null);
}

async function handleTechClaimTicket() {
  const ticket = state.tickets.find((t) => t.id === state.techSelectedTicketId);
  if (!ticket) return;
  const tech = getActiveTechnician();
  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticket.id)}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedTo: tech.id, actorName: `${tech.name} - Soporte TI` })
    });
    upsertTicketInState(data.ticket);
    renderKPIsAndCounts();
    renderTechWorkspace();
  } catch (err) {
    alert(err.message || 'No se pudo asignar el ticket.');
  }
}

async function handleTechAssignChange(event) {
  const ticket = state.tickets.find((t) => t.id === state.techSelectedTicketId);
  if (!ticket) return;
  const actor = getActiveTechnician();
  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticket.id)}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedTo: event.target.value || null, actorName: `${actor.name} - Soporte TI` })
    });
    upsertTicketInState(data.ticket);
    renderKPIsAndCounts();
    renderTechWorkspace();
  } catch (err) {
    alert(err.message || 'No se pudo actualizar la asignación.');
    renderTechWorkspace();
  }
}

async function handleTechStatusChange(event) {
  const ticket = state.tickets.find((t) => t.id === state.techSelectedTicketId);
  if (!ticket || !STATUS_META[event.target.value]) return;
  const tech = getActiveTechnician();
  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticket.id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: event.target.value, actorName: `${tech.name} - Soporte TI` })
    });
    upsertTicketInState(data.ticket);
    await fetchNotifications();
    renderKPIsAndCounts();
    renderNotifications();
    renderTicketList();
    renderTechWorkspace();
  } catch (err) {
    alert(err.message || 'No se pudo actualizar el estado del ticket.');
    renderTechWorkspace();
  }
}

async function handleTechReplySubmit(event) {
  event.preventDefault();
  const ticket = state.tickets.find((t) => t.id === state.techSelectedTicketId);
  if (!ticket || !dom.techReplyTextarea) return;
  const text = dom.techReplyTextarea.value.trim();
  const visibility = dom.techReplyVisibility?.value === 'internal' ? 'internal' : 'public';
  const files = dom.techReplyAttachmentsInput?.files ? Array.from(dom.techReplyAttachmentsInput.files) : [];
  if (!text && files.length === 0) return;

  const tech = getActiveTechnician();
  const attachments = files.map((file) => ({ name: file.name, size: formatFileSize(file.size), url: '#' }));
  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticket.id)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text, visibility, role: 'agent', author: `${tech.name} - Soporte TI`, avatar: tech.avatar, attachments })
    });
    upsertTicketInState(data.ticket);
    if (visibility === 'public') await fetchNotifications();
    dom.techReplyTextarea.value = '';
    if (dom.techReplyAttachmentsInput) dom.techReplyAttachmentsInput.value = '';
    renderKPIsAndCounts();
    renderNotifications();
    renderTicketList();
    renderTechWorkspace();
  } catch (err) {
    alert(err.message || 'No se pudo enviar la respuesta.');
  }
}

async function handleTechCopyTicketId() {
  const ticket = state.tickets.find((t) => t.id === state.techSelectedTicketId);
  if (!ticket) return;
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(ticket.id);
  } catch { /* respaldo silencioso */ }
  if (dom.techCopyTicketIdLabel) {
    dom.techCopyTicketIdLabel.textContent = '¡Copiado!';
    setTimeout(() => { if (dom.techCopyTicketIdLabel) dom.techCopyTicketIdLabel.textContent = 'Copiar ID'; }, 1800);
  }
}

// ============================================================================
// 12. PANEL EJECUTIVO DEL ADMINISTRADOR
// ============================================================================

function setAdminErrorBanner(message) {
  if (!dom.adminErrorBanner) return;
  dom.adminErrorBanner.textContent = message || '';
  dom.adminErrorBanner.hidden = !message;
}

function createProgressMetricCell(percentValue, fillModifier = '') {
  const td = document.createElement('td');
  const wrap = document.createElement('div');
  wrap.className = 'admin-table__metric';
  const label = document.createElement('span');
  label.className = 'admin-table__metric-label';
  const track = document.createElement('div');
  track.className = 'admin-progress';
  const fill = document.createElement('div');
  fill.className = `admin-progress__fill${fillModifier ? ` ${fillModifier}` : ''}`;

  if (percentValue === null || percentValue === undefined) {
    label.textContent = '—';
    fill.style.width = '0%';
  } else {
    const safePct = clampPercent(percentValue);
    label.textContent = `${safePct}%`;
    fill.style.width = `${safePct}%`;
  }
  track.appendChild(fill);
  wrap.append(label, track);
  td.appendChild(wrap);
  return td;
}

function renderAdminBreakdown(container, items, semanticType = '') {
  if (!container) return;
  container.innerHTML = '';
  if (!Array.isArray(items) || items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'ticket-card__meta';
    empty.textContent = 'Sin datos disponibles.';
    container.appendChild(empty);
    return;
  }

  items.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'admin-bar-item';
    const header = document.createElement('div');
    header.className = 'admin-bar-item__header';
    const label = document.createElement('span');
    label.className = 'admin-bar-item__label';
    label.textContent = item.label;
    const value = document.createElement('span');
    value.className = 'admin-bar-item__value';
    value.textContent = `${item.count} (${clampPercent(item.percentage)}%)`;
    header.append(label, value);

    const track = document.createElement('div');
    track.className = 'admin-progress';
    const fill = document.createElement('div');
    const modifier =
      semanticType === 'status' || semanticType === 'priority'
        ? ` admin-progress__fill--${item.key}`
        : '';
    fill.className = `admin-progress__fill${modifier}`;
    fill.style.width = `${clampPercent(item.percentage)}%`;

    track.appendChild(fill);
    row.append(header, track);
    container.appendChild(row);
  });
}

function renderAdminRecentCsat(recentCsat = []) {
  if (!dom.adminRecentCsatList || !dom.adminRecentCsatEmpty) return;
  if (dom.adminRecentCsatCount) dom.adminRecentCsatCount.textContent = String(recentCsat.length);
  dom.adminRecentCsatList.innerHTML = '';

  if (recentCsat.length === 0) {
    dom.adminRecentCsatEmpty.hidden = false;
    return;
  }

  dom.adminRecentCsatEmpty.hidden = true;
  recentCsat.slice(0, 6).forEach((entry) => {
    const card = document.createElement('article');
    card.className = 'admin-csat-card';

    const header = document.createElement('div');
    header.className = 'admin-csat-card__header';
    const idTag = document.createElement('span');
    idTag.className = 'ticket-id-tag';
    idTag.textContent = entry.ticketId;

    const stars = '★'.repeat(entry.rating) + '☆'.repeat(Math.max(0, 5 - entry.rating));
    const ratingSpan = document.createElement('span');
    ratingSpan.className = 'admin-csat-card__rating';
    ratingSpan.textContent = `${stars} (${entry.rating}/5)`;
    header.append(idTag, ratingSpan);

    const subject = document.createElement('h3');
    subject.className = 'admin-csat-card__subject';
    subject.textContent = entry.subject;

    const comment = document.createElement('p');
    comment.className = 'admin-csat-card__comment';
    comment.textContent = entry.comment ? `“${entry.comment}”` : 'Sin comentario adicional.';

    const footer = document.createElement('div');
    footer.className = 'admin-csat-card__footer';
    const meta = document.createElement('span');
    const dateStr = entry.submittedAt ? ` • ${formatIsoDateTime(entry.submittedAt)}` : '';
    meta.textContent = `Técnico: ${entry.technicianName}${dateStr}`;

    const auditLink = document.createElement('button');
    auditLink.type = 'button';
    auditLink.className = 'link-button';
    auditLink.textContent = 'Auditar';
    auditLink.addEventListener('click', () => openAdminAuditModal(entry.ticketId));

    footer.append(meta, auditLink);
    card.append(header, subject, comment, footer);
    dom.adminRecentCsatList.appendChild(card);
  });
}

async function handleAdminAssignChange(ticketId, nextAssignee, selectEl) {
  if (!ticketId) return;
  if (selectEl) selectEl.disabled = true;
  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticketId)}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ assignedTo: nextAssignee || null, actorName: `${state.user.name} (Admin)` })
    });
    upsertTicketInState(data.ticket);
    renderKPIsAndCounts();
    await refreshAndRenderAdminDashboard();
  } catch (err) {
    setAdminErrorBanner(err.message || 'No se pudo reasignar el ticket.');
    if (selectEl) selectEl.disabled = false;
  }
}

async function handleAdminStatusChange(ticketId, nextStatus, selectEl) {
  if (!ticketId || !STATUS_META[nextStatus]) return;
  if (selectEl) selectEl.disabled = true;
  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticketId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus, actorName: `${state.user.name} (Admin)` })
    });
    upsertTicketInState(data.ticket);
    await fetchNotifications();
    renderKPIsAndCounts();
    renderNotifications();
    await refreshAndRenderAdminDashboard();
  } catch (err) {
    setAdminErrorBanner(err.message || 'No se pudo actualizar el estado del ticket.');
    if (selectEl) selectEl.disabled = false;
  }
}

async function handleAdminDeleteTicket(ticketId) {
  if (!ticketId) return;
  const confirmed = window.confirm(
    `¿Seguro que deseas eliminar permanentemente el ticket ${ticketId}? Esta acción borrará la incidencia y sus notificaciones asociadas.`
  );
  if (!confirmed) return;

  try {
    await apiFetch(`/api/tickets/${encodeURIComponent(ticketId)}`, { method: 'DELETE' });
    state.tickets = state.tickets.filter((t) => t.id !== ticketId);
    if (state.adminAuditTicketId === ticketId) closeAdminAuditModal();
    await fetchNotifications();
    renderKPIsAndCounts();
    renderNotifications();
    await refreshAndRenderAdminDashboard();
  } catch (err) {
    setAdminErrorBanner(err.message || 'No se pudo eliminar el ticket.');
  }
}

function createAdminTicketRow(ticket, options = {}) {
  const { isCritical = false, showDelete = false } = options;
  const statusInfo = STATUS_META[ticket.status] || STATUS_META.open;
  const slaInfo = ticket.slaAlert ? ticket : state.adminMetrics?.slaByTicketId?.[ticket.id];

  const row = document.createElement('article');
  row.className = `admin-ticket-row${isCritical ? ' admin-ticket-row--critical' : ''}`;

  const info = document.createElement('div');
  info.className = 'admin-ticket-row__info';
  const badges = document.createElement('div');
  badges.className = 'admin-ticket-row__badges';

  const idTag = document.createElement('span');
  idTag.className = 'ticket-id-tag';
  idTag.textContent = ticket.id;

  const statusBadge = document.createElement('span');
  statusBadge.className = `status-badge ${statusInfo.badgeClass}`;
  statusBadge.textContent = statusInfo.label;

  const priorityBadge = document.createElement('span');
  priorityBadge.className = `status-badge ${ticket.priority === 'alta' ? 'status-badge--waiting' : 'status-badge--open'}`;
  priorityBadge.textContent = `Prioridad ${getPriorityLabel(ticket.priority)}`;

  badges.append(idTag, statusBadge, priorityBadge);

  if (slaInfo?.slaAlert) {
    const slaBadge = document.createElement('span');
    slaBadge.className = 'admin-sla-badge';
    slaBadge.textContent = slaInfo.slaAlert;
    badges.appendChild(slaBadge);
  }

  const title = document.createElement('h3');
  title.className = 'admin-ticket-row__title';
  title.textContent = ticket.subject;
  const meta = document.createElement('p');
  meta.className = 'admin-ticket-row__meta';
  meta.textContent = `${ticket.requesterName || 'Usuario'} (${ticket.requesterDepartment || 'Sin área'}) • ${getCategoryLabel(ticket.category)} • Asignado a: ${getTechnicianLabel(ticket.assignedTo)}`;
  info.append(badges, title, meta);

  const controls = document.createElement('div');
  controls.className = 'admin-ticket-row__controls';

  const assignSelect = document.createElement('select');
  assignSelect.className = 'filter-select';
  assignSelect.setAttribute('aria-label', `Asignar ticket ${ticket.id}`);
  fillSelectWithOptions(assignSelect, 'Sin asignar', Object.values(state.technicians).map((t) => [t.id, t.name]));
  assignSelect.value = ticket.assignedTo || '';
  assignSelect.addEventListener('change', (e) => handleAdminAssignChange(ticket.id, e.target.value, assignSelect));

  const statusSelect = document.createElement('select');
  statusSelect.className = 'filter-select';
  statusSelect.setAttribute('aria-label', `Cambiar estado de ${ticket.id}`);
  Object.entries(STATUS_META).forEach(([key, cfg]) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = cfg.label;
    statusSelect.appendChild(opt);
  });
  statusSelect.value = ticket.status;
  statusSelect.addEventListener('change', (e) => handleAdminStatusChange(ticket.id, e.target.value, statusSelect));

  const auditBtn = document.createElement('button');
  auditBtn.type = 'button';
  auditBtn.className = 'btn btn--secondary btn--sm';
  auditBtn.textContent = 'Auditar';
  auditBtn.addEventListener('click', () => openAdminAuditModal(ticket.id));

  controls.append(assignSelect, statusSelect, auditBtn);

  if (showDelete) {
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn--danger-outline btn--sm';
    deleteBtn.textContent = 'Eliminar';
    deleteBtn.addEventListener('click', () => handleAdminDeleteTicket(ticket.id));
    controls.appendChild(deleteBtn);
  }

  row.append(info, controls);
  return row;
}

function getAdminFilteredTickets() {
  const queryNorm = normalizeText(state.adminSearchQuery);
  return state.tickets.filter((ticket) => {
    if (state.adminStatusFilter && ticket.status !== state.adminStatusFilter) return false;
    if (state.adminPriorityFilter && ticket.priority !== state.adminPriorityFilter) return false;
    if (state.adminCategoryFilter && ticket.category !== state.adminCategoryFilter) return false;
    if (state.adminAssigneeFilter === 'unassigned' && ticket.assignedTo) return false;
    if (
      state.adminAssigneeFilter &&
      state.adminAssigneeFilter !== 'unassigned' &&
      ticket.assignedTo !== state.adminAssigneeFilter
    ) {
      return false;
    }
    if (queryNorm) {
      return normalizeText(
        [
          ticket.id, ticket.subject, ticket.requesterName, ticket.requesterDepartment, ticket.requesterEmail,
          getCategoryLabel(ticket.category), getPriorityLabel(ticket.priority),
          getTechnicianLabel(ticket.assignedTo), STATUS_META[ticket.status]?.label || ''
        ].join(' ')
      ).includes(queryNorm);
    }
    return true;
  });
}

function resetAdminFilters() {
  state.adminSearchQuery = '';
  state.adminStatusFilter = '';
  state.adminPriorityFilter = '';
  state.adminCategoryFilter = '';
  state.adminAssigneeFilter = '';
  if (dom.adminAuditSearchInput) dom.adminAuditSearchInput.value = '';
  if (dom.globalSearchInput && state.activeView === 'admin') dom.globalSearchInput.value = '';
  if (dom.adminFilterStatus) dom.adminFilterStatus.value = '';
  if (dom.adminFilterPriority) dom.adminFilterPriority.value = '';
  if (dom.adminFilterCategory) dom.adminFilterCategory.value = '';
  if (dom.adminFilterAssignee) dom.adminFilterAssignee.value = '';
  renderAdminAuditTicketsList();
}

function renderAdminAuditTicketsList() {
  if (!dom.adminAllTicketsList || !dom.adminAllTicketsEmpty) return;
  const filtered = getAdminFilteredTickets();

  dom.adminAllTicketsList.innerHTML = '';
  dom.adminAllTicketsEmpty.hidden = filtered.length > 0;
  filtered.forEach((ticket) => {
    const isCritical =
      Boolean(state.adminMetrics?.slaByTicketId?.[ticket.id]?.isStagnant) ||
      (ticket.status !== 'resolved' && ticket.priority === 'alta' && (ticket.status === 'open' || !ticket.assignedTo));
    dom.adminAllTicketsList.appendChild(createAdminTicketRow(ticket, { isCritical, showDelete: true }));
  });
}

function renderAdminDashboard() {
  const metrics = state.adminMetrics;
  if (!metrics) return;
  const { overview, technicians = [], unassigned, breakdowns, criticalTickets = [], recentCsat = [] } = metrics;

  if (dom.adminKpiTotal) dom.adminKpiTotal.textContent = String(overview.totalTickets ?? 0);
  if (dom.adminKpiTotalSub) {
    const activeTotal = overview.activeTicketsCount ?? Math.max(0, (overview.totalTickets ?? 0) - (overview.resolvedCount ?? 0));
    dom.adminKpiTotalSub.textContent = `${activeTotal} activas • ${overview.resolvedCount ?? 0} resueltas`;
  }
  const globalPct = clampPercent(overview.globalResolutionRate ?? 0);
  if (dom.adminKpiResolutionRate) dom.adminKpiResolutionRate.textContent = `${globalPct}%`;
  if (dom.adminKpiResolutionBar) dom.adminKpiResolutionBar.style.width = `${globalPct}%`;
  if (dom.adminKpiResolutionSub) dom.adminKpiResolutionSub.textContent = `${overview.resolvedCount ?? 0} de ${overview.totalTickets ?? 0} resueltas`;
  if (dom.adminKpiUnassigned) dom.adminKpiUnassigned.textContent = String(overview.unassignedActiveCount ?? 0);
  if (dom.adminKpiUnassignedSub) {
    dom.adminKpiUnassignedSub.textContent =
      overview.stagnantCount > 0
        ? `${overview.stagnantCount} ticket(s) con SLA excedido`
        : 'Pendientes de tomar por TIC';
  }

  if (dom.adminKpiCsat) {
    dom.adminKpiCsat.textContent = overview.avgCsat === null || overview.avgCsat === undefined ? '—' : `${overview.avgCsat} / 5`;
  }
  if (dom.adminKpiCsatSub) {
    dom.adminKpiCsatSub.textContent = overview.csatResponsesCount > 0 ? `${overview.csatResponsesCount} encuesta(s) registradas` : 'Sin encuestas aún';
  }
  if (dom.adminKpiResolutionTime) {
    dom.adminKpiResolutionTime.textContent =
      overview.avgResolutionHours !== null && overview.avgResolutionHours !== undefined
        ? `Tiempo medio de resolución: ~${overview.avgResolutionHours} h`
        : 'Tiempo medio de resolución: —';
  }

  if (dom.adminTechTableBody) {
    dom.adminTechTableBody.innerHTML = '';
    const rows = [...technicians, ...(unassigned ? [{ ...unassigned, isUnassigned: true }] : [])];
    rows.forEach((row) => {
      const tr = document.createElement('tr');
      if (row.isUnassigned) tr.className = 'admin-table__row--unassigned';

      const tdName = document.createElement('td');
      tdName.className = 'admin-table__tech-name';
      tdName.appendChild(document.createTextNode(row.name));
      if (row.isOverloaded) {
        const overBadge = document.createElement('span');
        overBadge.className = 'admin-overload-badge';
        overBadge.textContent = 'Sobrecarga';
        tdName.appendChild(overBadge);
      }
      if (!row.isUnassigned && Array.isArray(row.specialties) && row.specialties.length > 0) {
        const specSpan = document.createElement('span');
        specSpan.className = 'admin-tech-specialty';
        specSpan.textContent = row.specialties.map((s) => getCategoryLabel(s)).join(' • ');
        tdName.appendChild(specSpan);
      }

      const tdAssigned = document.createElement('td');
      tdAssigned.className = 'is-num';
      tdAssigned.textContent = String(row.assignedTotal ?? 0);
      const tdActive = document.createElement('td');
      tdActive.className = 'is-num';
      tdActive.textContent = String(row.activeCount ?? 0);
      const tdResolved = document.createElement('td');
      tdResolved.className = 'is-num';
      tdResolved.textContent = String(row.resolvedCount ?? 0);

      const loadModifier = row.isUnassigned
        ? 'admin-progress__fill--muted'
        : row.isOverloaded
          ? 'admin-progress__fill--overload'
          : 'admin-progress__fill--in-progress';
      const tdLoad = createProgressMetricCell(row.activeLoadShare ?? 0, loadModifier);

      const resModifier = row.isUnassigned ? 'admin-progress__fill--muted' : 'admin-progress__fill--resolved';
      const tdIndividual = createProgressMetricCell(row.resolutionRateIndividual, resModifier);
      const tdTeamShare = createProgressMetricCell(row.teamResolvedShare ?? 0, row.isUnassigned ? 'admin-progress__fill--muted' : '');

      const tdCsat = document.createElement('td');
      tdCsat.className = 'is-num';
      tdCsat.textContent = row.avgCsat === null || row.avgCsat === undefined ? '—' : `${row.avgCsat} / 5`;

      tr.append(tdName, tdAssigned, tdActive, tdResolved, tdLoad, tdIndividual, tdTeamShare, tdCsat);
      dom.adminTechTableBody.appendChild(tr);
    });
  }

  renderAdminBreakdown(dom.adminBreakdownStatus, breakdowns?.byStatus, 'status');
  renderAdminBreakdown(dom.adminBreakdownCategory, breakdowns?.byCategory);
  renderAdminBreakdown(dom.adminBreakdownPriority, breakdowns?.byPriority, 'priority');
  renderAdminBreakdown(dom.adminBreakdownDepartment, breakdowns?.byDepartment);

  renderAdminRecentCsat(recentCsat);

  if (dom.adminCriticalCount) dom.adminCriticalCount.textContent = String(criticalTickets.length);
  if (dom.adminCriticalList && dom.adminCriticalEmpty) {
    dom.adminCriticalList.innerHTML = '';
    dom.adminCriticalEmpty.hidden = criticalTickets.length > 0;
    criticalTickets.forEach((ticket) => {
      dom.adminCriticalList.appendChild(createAdminTicketRow(ticket, { isCritical: true, showDelete: false }));
    });
  }

  renderAdminAuditTicketsList();
}

async function refreshAndRenderAdminDashboard() {
  if (dom.adminRefreshBtn) dom.adminRefreshBtn.disabled = true;
  try {
    await Promise.all([fetchTickets(), fetchAdminMetrics()]);
    renderAdminDashboard();
  } catch (err) {
    console.error('[TicketJC] Error al cargar Panel Admin:', err);
  } finally {
    if (dom.adminRefreshBtn) dom.adminRefreshBtn.disabled = false;
  }
}

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function handleAdminExportCsv() {
  const rowsToExport = getAdminFilteredTickets();
  const headers = [
    'ID', 'Asunto', 'Solicitante', 'Departamento', 'Categoría', 'Prioridad',
    'Estado', 'Técnico asignado', 'Fecha creación', 'Fecha resolución', 'Horas resolución', 'CSAT'
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  rowsToExport.forEach((t) => {
    const row = [
      t.id,
      t.subject,
      t.requesterName || '',
      t.requesterDepartment || '',
      getCategoryLabel(t.category),
      getPriorityLabel(t.priority),
      STATUS_META[t.status]?.label || t.status,
      getTechnicianLabel(t.assignedTo),
      t.createdAtLabel || t.createdAt || '',
      t.resolvedAt ? formatIsoDateTime(t.resolvedAt) : '',
      computeTicketResolutionHours(t),
      t.csat?.rating ? `${t.csat.rating}/5` : ''
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  });

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `TicketJC-reporte-admin-${today}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

async function openAdminAuditModal(ticketId) {
  if (!dom.adminAuditModal || !ticketId) return;
  state.adminAuditTicketId = ticketId;
  if (dom.adminAuditNoteFeedback) { dom.adminAuditNoteFeedback.hidden = true; dom.adminAuditNoteFeedback.textContent = ''; }
  if (dom.adminAuditNoteTextarea) dom.adminAuditNoteTextarea.value = '';

  let ticket = state.tickets.find((t) => t.id === ticketId) || null;
  try {
    const freshTicket = await fetchTicketById(ticketId);
    if (freshTicket) ticket = freshTicket;
  } catch (err) {
    console.error('[TicketJC] Error al cargar ticket para auditoría:', err);
  }
  if (!ticket) return;

  const statusInfo = STATUS_META[ticket.status] || STATUS_META.open;
  if (dom.adminAuditModalId) dom.adminAuditModalId.textContent = ticket.id;
  if (dom.adminAuditModalStatus) {
    dom.adminAuditModalStatus.className = `status-badge ${statusInfo.badgeClass}`;
    dom.adminAuditModalStatus.textContent = statusInfo.label;
  }
  if (dom.adminAuditModalTitle) dom.adminAuditModalTitle.textContent = ticket.subject;
  if (dom.adminAuditModalMeta) {
    dom.adminAuditModalMeta.textContent = `${ticket.requesterName || 'Usuario'} (${ticket.requesterDepartment || 'Sin área'}) • ${ticket.requesterEmail || ''} • ${getCategoryLabel(ticket.category)} • Prioridad ${getPriorityLabel(ticket.priority)} • Asignado a: ${getTechnicianLabel(ticket.assignedTo)} • Creado: ${ticket.createdAtLabel}`;
  }
  if (dom.adminAuditDescription) dom.adminAuditDescription.textContent = ticket.description || '';
  renderDynamicFieldsList(dom.adminAuditDynamicFields, ticket.dynamicFields);
  renderAttachmentsList(dom.adminAuditAttachments, ticket.attachments);

  if (dom.adminAuditExtraInfo) {
    const extras = [];
    if (ticket.resolvedAt) extras.push(`Resuelto el: ${formatIsoDateTime(ticket.resolvedAt)}`);
    if (ticket.csat) extras.push(`CSAT: ${ticket.csat.rating}/5${ticket.csat.comment ? ` (“${ticket.csat.comment}”)` : ''}`);
    dom.adminAuditExtraInfo.textContent = extras.join(' • ');
    dom.adminAuditExtraInfo.hidden = extras.length === 0;
  }
  renderThreadMessages(dom.adminAuditThread, ticket.messages, { includeInternal: true });
  dom.adminAuditModal.classList.add('is-open');
  dom.adminAuditModal.setAttribute('aria-hidden', 'false');
  dom.closeAdminAuditBtn?.focus();
}

function closeAdminAuditModal() {
  if (!dom.adminAuditModal) return;
  state.adminAuditTicketId = null;
  dom.adminAuditModal.classList.remove('is-open');
  dom.adminAuditModal.setAttribute('aria-hidden', 'true');
}

async function handleAdminAuditNoteSubmit(event) {
  event.preventDefault();
  const ticketId = state.adminAuditTicketId;
  const text = dom.adminAuditNoteTextarea?.value.trim() || '';
  if (!ticketId || !text) return;

  if (dom.adminAuditNoteSubmitBtn) dom.adminAuditNoteSubmitBtn.disabled = true;
  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticketId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        text,
        visibility: 'internal',
        role: 'agent',
        author: `${state.user.name} (Admin)`,
        avatar: state.user.avatar,
        attachments: []
      })
    });
    upsertTicketInState(data.ticket);
    renderThreadMessages(dom.adminAuditThread, data.ticket.messages, { includeInternal: true });
    if (dom.adminAuditNoteTextarea) dom.adminAuditNoteTextarea.value = '';
    if (dom.adminAuditNoteFeedback) {
      dom.adminAuditNoteFeedback.textContent = 'Nota interna guardada para el equipo de soporte TIC.';
      dom.adminAuditNoteFeedback.hidden = false;
    }
  } catch (err) {
    setAdminErrorBanner(err.message || 'No se pudo guardar la nota interna.');
  } finally {
    if (dom.adminAuditNoteSubmitBtn) dom.adminAuditNoteSubmitBtn.disabled = false;
  }
}

// ============================================================================
// 13. ACCIONES DE USUARIO FINAL, MODAL DE CREACIÓN Y CSAT
// ============================================================================

async function selectTicket(ticketId, options = {}) {
  const { toggleMobilePreview = false } = options;
  state.selectedTicketId = ticketId;
  if (toggleMobilePreview) {
    if (state.expandedMobileCards.has(ticketId)) state.expandedMobileCards.delete(ticketId);
    else { state.expandedMobileCards.clear(); state.expandedMobileCards.add(ticketId); }
  }
  renderTicketList();
  try {
    const freshTicket = await fetchTicketById(ticketId);
    if (freshTicket && state.selectedTicketId === ticketId) renderTicketDetail(freshTicket);
  } catch (err) {
    console.error('[TicketJC] Error al obtener detalle del ticket:', err);
  }
}

async function handleCopyTicketId() {
  const ticket = state.tickets.find((t) => t.id === state.selectedTicketId);
  if (!ticket) return;
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(ticket.id);
  } catch { /* respaldo silencioso */ }
  if (dom.copyTicketIdLabel) {
    dom.copyTicketIdLabel.textContent = '¡Copiado!';
    setTimeout(() => { if (dom.copyTicketIdLabel) dom.copyTicketIdLabel.textContent = 'Copiar ID'; }, 1800);
  }
}

async function updateTicketStatus(newStatus) {
  const ticket = state.tickets.find((t) => t.id === state.selectedTicketId);
  if (!ticket) return;
  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticket.id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: newStatus, actorName: `${state.user.name} (Usuario)` })
    });
    upsertTicketInState(data.ticket);
    await fetchNotifications();
    renderKPIsAndCounts();
    renderNotifications();
    renderTicketList();
    if (state.sessionRole === 'technician') renderTechWorkspace();
  } catch (err) {
    alert(err.message || 'No se pudo actualizar el estado del ticket.');
  }
}

async function handleReplySubmit(event) {
  event.preventDefault();
  const ticket = state.tickets.find((t) => t.id === state.selectedTicketId);
  if (!ticket || !dom.replyTextarea) return;
  const text = dom.replyTextarea.value.trim();
  const files = dom.replyAttachmentsInput?.files ? Array.from(dom.replyAttachmentsInput.files) : [];
  if (!text && files.length === 0) return;

  const attachments = files.map((file) => ({ name: file.name, size: formatFileSize(file.size), url: '#' }));
  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticket.id)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text, visibility: 'public', role: 'user', author: `${state.user.name} (Usuario)`, avatar: state.user.avatar, attachments })
    });
    upsertTicketInState(data.ticket);
    dom.replyTextarea.value = '';
    if (dom.replyAttachmentsInput) dom.replyAttachmentsInput.value = '';
    if (dom.replyAttachLabel) dom.replyAttachLabel.textContent = 'Adjuntar archivos (Arrastra o haz clic)';
    renderKPIsAndCounts();
    renderTicketList();
  } catch (err) {
    alert(err.message || 'No se pudo enviar la respuesta.');
  }
}

async function handleCsatSubmit(event) {
  event.preventDefault();
  const ticket = state.tickets.find((t) => t.id === state.selectedTicketId);
  if (!ticket || !dom.csatSurveyForm) return;
  const formData = new FormData(dom.csatSurveyForm);
  const rating = Number(formData.get('csatRating'));
  const resolved = String(formData.get('csatResolved') || '');
  const comment = String(formData.get('csatComment') || '').trim();
  if (!rating || !resolved) return;

  try {
    const data = await apiFetch(`/api/tickets/${encodeURIComponent(ticket.id)}/csat`, {
      method: 'POST',
      body: JSON.stringify({ rating, resolved, comment })
    });
    upsertTicketInState(data.ticket);
    renderTicketDetail(data.ticket);
  } catch (err) {
    alert(err.message || 'No se pudo registrar la valoración.');
  }
}

function renderDynamicFormFields(categoryKey) {
  if (!dom.dynamicFieldsContainer) return;
  dom.dynamicFieldsContainer.innerHTML = '';
  (CATEGORY_CONFIG[categoryKey]?.dynamicFields || []).forEach((field) => {
    const group = document.createElement('div');
    group.className = 'form-group';
    const label = document.createElement('label');
    label.className = 'form-label';
    label.htmlFor = field.id;
    label.textContent = field.label;
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'form-input';
    input.id = field.id;
    input.name = `dyn_${field.name}`;
    input.dataset.dynamicKey = field.name;
    input.placeholder = field.placeholder;
    group.append(label, input);
    dom.dynamicFieldsContainer.appendChild(group);
  });
}

function updatePriorityHint(priorityKey) {
  if (dom.newPriorityHint) dom.newPriorityHint.textContent = PRIORITY_CONFIG[priorityKey]?.hint || '';
}

function setCreateModalExpanded(isOpen) {
  [dom.openCreateTicketBtn, dom.homeNewTicketBtn, dom.techOpenCreateTicketBtn, dom.helpNewTicketBtn].forEach((btn) => {
    if (btn) btn.setAttribute('aria-expanded', String(isOpen));
  });
}

function openCreateModal() {
  if (!dom.createModal) return;
  closeHeaderPopovers();
  dom.createModal.classList.add('is-open');
  dom.createModal.setAttribute('aria-hidden', 'false');
  setCreateModalExpanded(true);
  renderDynamicFormFields(dom.newCategorySelect?.value || '');
  updatePriorityHint(dom.newPrioritySelect?.value || '');
  dom.newCategorySelect?.focus();
}

function closeCreateModal() {
  if (!dom.createModal) return;
  dom.createModal.classList.remove('is-open');
  dom.createModal.setAttribute('aria-hidden', 'true');
  setCreateModalExpanded(false);
}

async function handleCreateTicketSubmit(event) {
  event.preventDefault();
  const category = dom.newCategorySelect?.value || '';
  const priority = dom.newPrioritySelect?.value || '';
  const subject = dom.newSubjectInput?.value.trim() || '';
  const description = dom.newDescriptionTextarea?.value.trim() || '';
  if (!category || !priority || !subject || !description) return;

  const dynamicFields = {};
  dom.dynamicFieldsContainer?.querySelectorAll('input[data-dynamic-key]').forEach((input) => {
    const val = input.value.trim();
    if (val) dynamicFields[input.dataset.dynamicKey] = val;
  });

  const files = dom.newAttachmentsInput?.files ? Array.from(dom.newAttachmentsInput.files) : [];
  const attachments = files.map((file) => ({ name: file.name, size: formatFileSize(file.size), url: '#' }));

  try {
    const data = await apiFetch('/api/tickets', {
      method: 'POST',
      body: JSON.stringify({
        subject, category, priority, description, dynamicFields, attachments,
        requesterName: state.user.name,
        requesterDepartment: state.user.department,
        requesterEmail: state.user.email
      })
    });
    upsertTicketInState(data.ticket);
    await fetchNotifications();
    dom.createTicketForm?.reset();
    renderDynamicFormFields('');
    updatePriorityHint('');
    closeCreateModal();

    state.selectedTicketId = data.ticket.id;
    state.techSelectedTicketId = data.ticket.id;
    renderKPIsAndCounts();
    renderNotifications();
    renderTicketList();
    if (state.sessionRole === 'technician') { switchView('technician'); renderTechWorkspace(); }
    else if (state.sessionRole === 'admin') { switchView('admin'); }
    else { state.activeTab = 'all'; switchView('tickets'); renderActiveTab(); renderTicketList(); }
  } catch (err) {
    alert(err.message || 'No se pudo registrar el ticket.');
  }
}

// ============================================================================
// 14. EVENTOS E INICIALIZACIÓN
// ============================================================================

function bindEvents() {
  initThemeToggle();
  dom.loginForm?.addEventListener('submit', handleLoginSubmit);

  document.querySelectorAll('[data-view]').forEach((link) => {
    link.addEventListener('click', (e) => { e.preventDefault(); closeHeaderPopovers(); switchView(link.dataset.view); });
  });

  dom.helpButton?.addEventListener('click', () => { closeHeaderPopovers(); switchView('help'); });
  dom.notificationsButton?.addEventListener('click', (e) => { e.stopPropagation(); toggleNotificationsPopover(); });
  dom.mobileNavNotifications?.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggleNotificationsPopover(); });
  dom.userProfileTrigger?.addEventListener('click', (e) => { e.stopPropagation(); toggleProfileMenu(); });

  dom.markAllReadBtn?.addEventListener('click', async () => {
    state.notifications.forEach((n) => { n.read = true; });
    renderNotifications();
    renderHomeView();
    try { await apiFetch('/api/notifications/read-all', { method: 'PATCH' }); } catch { /* silencioso */ }
  });

  dom.prefNotifyReplies?.addEventListener('change', (e) => {
    if (!state.user.preferences) state.user.preferences = {};
    state.user.preferences.notifyReplies = Boolean(e.target.checked);
  });
  dom.prefNotifyStatus?.addEventListener('change', (e) => {
    if (!state.user.preferences) state.user.preferences = {};
    state.user.preferences.notifyStatus = Boolean(e.target.checked);
  });
  dom.logoutButton?.addEventListener('click', handleLogoutSimulation);

  const handleGlobalSearch = (q, isSubmit = false) => {
    if (state.activeView === 'help') { state.helpSearchQuery = q; if (dom.helpSearchInput) dom.helpSearchInput.value = q; renderHelpCenter(); }
    else if (state.activeView === 'admin') { state.adminSearchQuery = q; if (dom.adminAuditSearchInput) dom.adminAuditSearchInput.value = q; renderAdminAuditTicketsList(); }
    else if (state.activeView === 'technician') { state.techSearchQuery = q; if (dom.techSearchInput) dom.techSearchInput.value = q; renderTechWorkspace(); }
    else { state.searchQuery = q; if (dom.ticketSearchInput) dom.ticketSearchInput.value = q; if (isSubmit) switchView('tickets'); renderTicketList(); }
  };

  dom.globalSearchForm?.addEventListener('submit', (e) => { e.preventDefault(); handleGlobalSearch(dom.globalSearchInput?.value || '', true); });
  dom.globalSearchInput?.addEventListener('input', (e) => handleGlobalSearch(e.target.value, false));

  [dom.openCreateTicketBtn, dom.homeNewTicketBtn, dom.techOpenCreateTicketBtn, dom.helpNewTicketBtn, dom.emptyCreateTicketBtn].forEach((btn) => {
    btn?.addEventListener('click', (e) => { e.preventDefault(); openCreateModal(); });
  });
  dom.mobileNavCreateTicket?.addEventListener('click', (e) => { e.preventDefault(); openCreateModal(); });

  dom.closeCreateTicketBtn?.addEventListener('click', closeCreateModal);
  dom.cancelCreateTicketBtn?.addEventListener('click', closeCreateModal);
  dom.createModal?.addEventListener('click', (e) => { if (e.target === dom.createModal) closeCreateModal(); });
  dom.newCategorySelect?.addEventListener('change', (e) => renderDynamicFormFields(e.target.value));
  dom.newPrioritySelect?.addEventListener('change', (e) => updatePriorityHint(e.target.value));
  dom.createTicketForm?.addEventListener('submit', handleCreateTicketSubmit);

  dom.ticketSearchInput?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    if (dom.globalSearchInput) dom.globalSearchInput.value = state.searchQuery;
    renderTicketList();
  });
  dom.filterCategory?.addEventListener('change', (e) => { state.categoryFilter = e.target.value; renderTicketList(); });
  dom.filterPriority?.addEventListener('change', (e) => { state.priorityFilter = e.target.value; renderTicketList(); });
  dom.moreFiltersBtn?.addEventListener('click', () => {
    if (!dom.advancedFiltersPanel || !dom.moreFiltersBtn) return;
    const willOpen = dom.advancedFiltersPanel.hidden;
    dom.advancedFiltersPanel.hidden = !willOpen;
    dom.moreFiltersBtn.setAttribute('aria-expanded', String(willOpen));
  });
  dom.resetFiltersBtn?.addEventListener('click', resetUserFilters);
  dom.emptyClearFiltersBtn?.addEventListener('click', resetUserFilters);
  dom.statusTabs.forEach((tab) => {
    tab.addEventListener('click', () => { state.activeTab = tab.dataset.status || 'all'; renderActiveTab(); renderTicketList(); });
  });

  dom.copyTicketIdBtn?.addEventListener('click', handleCopyTicketId);
  dom.closeTicketBtn?.addEventListener('click', () => updateTicketStatus('resolved'));
  dom.reopenTicketBtn?.addEventListener('click', () => updateTicketStatus('open'));
  dom.replyForm?.addEventListener('submit', handleReplySubmit);
  dom.replyAttachmentsInput?.addEventListener('change', () => {
    if (!dom.replyAttachLabel) return;
    const count = dom.replyAttachmentsInput.files?.length || 0;
    dom.replyAttachLabel.textContent = count > 0 ? `${count} archivo(s) seleccionado(s)` : 'Adjuntar archivos (Arrastra o haz clic)';
  });
  dom.csatSurveyForm?.addEventListener('submit', handleCsatSubmit);

  dom.techSearchInput?.addEventListener('input', (e) => { state.techSearchQuery = e.target.value; renderTechWorkspace(); });
  dom.techFilterCategory?.addEventListener('change', (e) => { state.techCategoryFilter = e.target.value; renderTechWorkspace(); });
  dom.techFilterPriority?.addEventListener('change', (e) => { state.techPriorityFilter = e.target.value; renderTechWorkspace(); });
  dom.techFilterAssignee?.addEventListener('change', (e) => { state.techAssigneeFilter = e.target.value; renderTechWorkspace(); });
  dom.techResetFiltersBtn?.addEventListener('click', resetTechFilters);
  dom.techEmptyClearFiltersBtn?.addEventListener('click', resetTechFilters);
  dom.techStatusTabs.forEach((tab) => {
    tab.addEventListener('click', () => { state.techActiveQueue = tab.dataset.queue || 'all'; renderTechWorkspace(); });
  });
  dom.techClaimTicketBtn?.addEventListener('click', handleTechClaimTicket);
  dom.techAssignSelect?.addEventListener('change', handleTechAssignChange);
  dom.techStatusSelect?.addEventListener('change', handleTechStatusChange);
  dom.techReplyForm?.addEventListener('submit', handleTechReplySubmit);
  dom.techCopyTicketIdBtn?.addEventListener('click', handleTechCopyTicketId);

  // Eventos Panel Admin
  dom.adminRefreshBtn?.addEventListener('click', refreshAndRenderAdminDashboard);
  dom.adminExportCsvBtn?.addEventListener('click', handleAdminExportCsv);
  dom.adminPrintBtn?.addEventListener('click', () => window.print());
  dom.adminAuditSearchInput?.addEventListener('input', (e) => { state.adminSearchQuery = e.target.value; renderAdminAuditTicketsList(); });
  dom.adminFilterStatus?.addEventListener('change', (e) => { state.adminStatusFilter = e.target.value; renderAdminAuditTicketsList(); });
  dom.adminFilterPriority?.addEventListener('change', (e) => { state.adminPriorityFilter = e.target.value; renderAdminAuditTicketsList(); });
  dom.adminFilterCategory?.addEventListener('change', (e) => { state.adminCategoryFilter = e.target.value; renderAdminAuditTicketsList(); });
  dom.adminFilterAssignee?.addEventListener('change', (e) => { state.adminAssigneeFilter = e.target.value; renderAdminAuditTicketsList(); });
  dom.adminResetFiltersBtn?.addEventListener('click', resetAdminFilters);
  dom.closeAdminAuditBtn?.addEventListener('click', closeAdminAuditModal);
  dom.adminAuditModal?.addEventListener('click', (e) => { if (e.target === dom.adminAuditModal) closeAdminAuditModal(); });
  dom.adminAuditNoteForm?.addEventListener('submit', handleAdminAuditNoteSubmit);
  dom.adminAuditDeleteBtn?.addEventListener('click', () => {
    if (state.adminAuditTicketId) handleAdminDeleteTicket(state.adminAuditTicketId);
  });

  dom.helpSearchInput?.addEventListener('input', (e) => { state.helpSearchQuery = e.target.value; renderHelpCenter(); });
  dom.closeHelpGuideBtn?.addEventListener('click', closeHelpGuideModal);
  dom.helpGuideModal?.addEventListener('click', (e) => { if (e.target === dom.helpGuideModal) closeHelpGuideModal(); });

  document.addEventListener('click', (e) => {
    if (!dom.notificationsWrapper?.contains(e.target) && !dom.userProfileWrapper?.contains(e.target)) closeHeaderPopovers();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeHeaderPopovers(); closeCreateModal(); closeHelpGuideModal(); closeAdminAuditModal(); }
  });
}

async function loadAuthenticatedWorkspace() {
  await fetchSession();
  if (state.authenticatedSession?.profile) {
    state.user = {
      ...structuredClone(state.defaultUser),
      ...state.authenticatedSession.profile,
      preferences: {
        ...state.defaultUser.preferences,
        ...(state.authenticatedSession.profile.preferences || {})
      }
    };
  }

  applyRoleNavigationVisibility();
  populateSelectCatalogs();
  renderUserProfile();

  const loaders = [fetchTickets(), fetchNotifications(), fetchGuides()];
  if (state.sessionRole === 'admin') loaders.push(fetchAdminMetrics());
  await Promise.all(loaders);

  const initialTicketsForUser = getOwnUserTickets();
  state.selectedTicketId = initialTicketsForUser[0]?.id ?? null;
  state.techSelectedTicketId = state.tickets[0]?.id ?? null;

  renderNotifications();
  renderKPIsAndCounts();
  renderActiveTab();
  renderTicketList();

  const initialView =
    state.sessionRole === 'admin'
      ? 'admin'
      : state.sessionRole === 'technician'
        ? 'technician'
        : 'tickets';

  switchView(initialView, { skipAdminFetch: true });
  if (state.sessionRole === 'admin') renderAdminDashboard();
  if (state.sessionRole === 'technician') {
    syncTechFilterInputs();
    renderTechWorkspace();
  }
}

async function initApp() {
  bindEvents();
  applyAuthScreenVisibility();
  if (!state.isAuthenticated) {
    return;
  }

  try {
    await loadAuthenticatedWorkspace();
  } catch (err) {
    console.error('[TicketJC] Error al inicializar la aplicación desde la API:', err);
    if (dom.ticketListEmptyState) {
      dom.ticketListEmptyState.hidden = false;
      if (dom.ticketListEmptyTitle) dom.ticketListEmptyTitle.textContent = 'No se pudo conectar con el servidor de TicketJC';
      if (dom.ticketListEmptyDescription) dom.ticketListEmptyDescription.textContent = 'Comprueba que el backend esté arrancado (npm start) y recarga la página.';
    }
  }
}

initApp();