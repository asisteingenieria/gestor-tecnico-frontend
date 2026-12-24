import axios from 'axios';
import { irAlLoginPorVencimiento } from '../utils/sesion';

// Configuración dinámica de la URL de la API
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api';

const api = axios.create({
    baseURL: API_BASE_URL,
});

// Interceptor para agregar el token automáticamente
api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem('token');
        if (token) {
            config.headers['x-auth-token'] = token;
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Interceptor para manejar errores de autenticación
api.interceptors.response.use(
    (response) => response,
    (error) => {
        // Sesión vencida o inválida: al login con el aviso (asistencia.md §81).
        if (error.response?.status === 401) irAlLoginPorVencimiento();
        if (error.response?.status === 403 && error.response?.data?.codigo === 'CAMBIO_PASSWORD_REQUERIDO'
            && window.location.pathname !== '/cambiar-password') {
            window.location.href = '/cambiar-password';
        }
        return Promise.reject(error);
    }
);

// === SERVICIOS DE USUARIOS ===
export const userService = {
    getTechnicians: () => api.get('/users/technicians'),
    getCoordinators: () => api.get('/users/coordinators'),
    getAll: () => api.get('/users'),
    getUsers: () => api.get('/users'), // Alias para compatibilidad
    getById: (id) => api.get(`/users/${id}`),
    create: (userData) => api.post('/users', userData),
    update: (id, userData) => api.put(`/users/${id}`, userData),
    delete: (id) => api.delete(`/users/${id}`),
    // Restablecer contraseñas desde el panel del admin: { modo: 'cedula'|'temporal', password? }.
    // La cuenta queda con cambio obligatorio en el próximo ingreso.
    restablecerPassword: (id, data) => api.post(`/users/${id}/restablecer-password`, data),
    buscarCuentasEmpleado: (q) => api.get('/users/cuentas-empleado', { params: { q } }),
    restablecerPasswordCuentaEmpleado: (id, data) => api.post(`/users/cuentas-empleado/${id}/restablecer-password`, data)
};

// === SERVICIOS DE ESTACIONES DE TRABAJO ===
export const workstationService = {
    getAll: () => api.get('/workstations'),
    getCatalog: (params = {}) => api.get('/workstations/catalog', { params }),
    getStats: () => api.get('/workstations/stats'),
    getHistory: (id) => api.get(`/workstations/${id}/history`),
    getById: (id) => api.get(`/workstations/${id}`),
    create: (stationData) => api.post('/workstations', stationData),
    update: (id, stationData) => api.put(`/workstations/${id}`, stationData),
    delete: (id) => api.delete(`/workstations/${id}`)
};

// === SERVICIOS DE INCIDENCIAS ===
export const incidentService = {
    getAll: (params = {}) => api.get('/incidents', { params }),
    getMyIncidents: () => api.get('/incidents/my-incidents'),
    getMyReports: () => api.get('/incidents/my-reports'),
    getPending: (params = {}) => api.get('/incidents/pending', { params }),
    getInSupervision: (params = {}) => api.get('/incidents/supervision', { params }),
    getApproved: (params = {}) => api.get('/incidents/approved', { params }),
    getReturnedIncidents: () => api.get('/incidents/returned'),
    getById: (id) => api.get(`/incidents/${id}`),
    getHistory: (id) => api.get(`/incidents/${id}/history`),
    getAttachments: (id) => api.get(`/incidents/${id}/attachments`),
    getStatsBySede: () => api.get('/incidents/stats/by-sede'),
    getTechniciansStatus: () => api.get('/incidents/stats/technicians'),
    getTechniciansRanking: () => api.get('/incidents/stats/technicians-ranking'),
    getCoordinatorsRanking: () => api.get('/incidents/stats/coordinators-ranking'),
    exportOldIncidents: (limit = 10) => api.get(`/incidents/export/old-incidents?limit=${limit}`),
    create: (incidentData) => api.post('/incidents', incidentData),
    createWithFiles: (formData) => api.post('/incidents/with-files', formData, {
        headers: {
            'Content-Type': 'multipart/form-data'
        }
    }),
    assignTechnician: (id, technicianId) => api.put(`/incidents/${id}/assign`, { technician_id: technicianId }),
    reassignTechnician: (id, technicianId, reason) => api.put(`/incidents/${id}/reassign`, { technician_id: technicianId, reason }),
    markAsResolved: (id, resolutionNotes) => api.put(`/incidents/${id}/resolve`, { resolution_notes: resolutionNotes }),
    returnToCreator: (id, returnReason) => api.put(`/incidents/${id}/return`, { return_reason: returnReason }),
    correctIncident: (id, corrections) => api.put(`/incidents/${id}/correct`, corrections),
    approve: (id, data) => api.put(`/incidents/${id}/approve`, data),
    reject: (id, rejectionReason) => api.put(`/incidents/${id}/reject`, { rejection_reason: rejectionReason }),
    getMyRatings: () => api.get('/incidents/my-ratings'),
    getTechnicianRatings: (technicianId) => api.get(`/incidents/ratings/${technicianId}`),
    sendApprovalAlerts: (incident_ids, alert_message) => api.post('/incidents/send-alerts', { incident_ids, alert_message }),
    getMyAlerts: () => api.get('/incidents/my-alerts'),
    markAlertAsRead: (alertId) => api.put(`/incidents/alerts/${alertId}/read`),
    dismissAlert: (alertId) => api.put(`/incidents/alerts/${alertId}/dismiss`)
};

// === SERVICIOS DE CHAT ===
export const chatService = {
    sendMessage: (to_user_id, message) => api.post('/chat/send', { to_user_id, message }),
    getMessages: (userId) => api.get(`/chat/messages/${userId}`),
    getConversations: () => api.get('/chat/conversations'),
    getAdminInfo: () => api.get('/chat/admin-info'),
    getUnreadCount: () => api.get('/chat/unread-count')
};

// === SERVICIOS DE ANALÍTICAS ===
export const analyticsService = {
    getOverview: () => api.get('/analytics/overview'),
    getIncidentsBySede: () => api.get('/analytics/by-sede'),
    getIncidentsByDepartment: () => api.get('/analytics/by-department'),
    getIncidentsByFailureType: () => api.get('/analytics/by-failure-type'),
    getTemporalTrend: (period = 30) => api.get(`/analytics/temporal-trend?period=${period}`),
    getTopFailingStations: (limit = 10) => api.get(`/analytics/top-failing-stations?limit=${limit}`),
    getTechnicianPerformance: (startDate, endDate) => {
        const params = startDate && endDate
            ? `?start_date=${startDate}&end_date=${endDate}`
            : '';
        return api.get(`/analytics/technician-performance${params}`);
    },
    getReportsByUser: () => api.get('/analytics/reports-by-user'),
    getHourlyDistribution: () => api.get('/analytics/hourly-distribution'),
    getWeekdayDistribution: () => api.get('/analytics/weekday-distribution'),
    getResolutionTimeAnalysis: () => api.get('/analytics/resolution-time-analysis'),
    getQualityMetrics: () => api.get('/analytics/quality-metrics'),
    getTechnicianDailyStats: (id, startDate, endDate) =>
        api.get(`/analytics/technician/${id}/daily-stats?start_date=${startDate}&end_date=${endDate}`),
    getTechnicianDailyIncidents: (id, date) =>
        api.get(`/analytics/technician/${id}/daily-incidents?date=${date}`)
};

// === SERVICIOS DE HISTORIAL DE COMPONENTES ===
export const assetHistoryService = {
    getStats: () => api.get('/activos-tecnico/historial/stats'),
    getFiltered: (params) => api.get('/activos-tecnico/historial/filtered', { params }),
    getByAsset: (id) => api.get(`/activos-tecnico/${id}/historial`),
    crearObservacion: (id, observaciones) => api.post(`/activos-tecnico/${id}/inventario`, { observaciones }),
    getObservaciones: (id) => api.get(`/activos-tecnico/${id}/inventario`),
    getNoProductivos: () => api.get('/activos-tecnico/no-productivos'),
    getEnBodega: () => api.get('/activos-tecnico/en-bodega'),
    getPendientesBaja: () => api.get('/activos-tecnico/pendientes-baja'),
    // Admin: aprobar (comentario obligatorio si no hay observación del técnico) o rechazar la baja.
    darDeBaja: (id, comentario) => api.put(`/activos-tecnico/${id}/dar-de-baja`, { comentario }),
    rechazarSolicitudBaja: (id, comentario) => api.put(`/activos-tecnico/${id}/rechazar-baja`, { comentario }),
    // Técnico: la baja se solicita con observación y se puede cancelar mientras está pendiente.
    solicitarBaja: (id, motivo) => api.post(`/activos-tecnico/${id}/solicitar-baja`, { motivo }),
    cancelarSolicitudBaja: (id) => api.post(`/activos-tecnico/${id}/cancelar-baja`),
    actualizarEstadoMantenimiento: (id, nuevoEstado) => api.put(`/activos-tecnico/${id}/estado-mantenimiento`, { nuevoEstado }),
    registrarMantenimiento: (id, datos) => api.post(`/activos-tecnico/${id}/mantenimientos`, datos),
    getHojaVida: (id) => api.get(`/activos-tecnico/${id}/hoja-vida`),
    trasladarPuesto: (id, puesto, site) => api.put(`/activos-tecnico/${id}/puesto`, { puesto, site })
};

// === SERVICIOS DE EMPLEADOS (users_company) ===
// Catálogo de cargos con sus clientes y sueldo de referencia, para RRHH y financiera (§61).
export const cargoService = {
    listar: () => api.get('/users-company/cargos'),
    crear: (data) => api.post('/users-company/cargos', data),
    actualizar: (id, data) => api.put(`/users-company/cargos/${id}`, data),
    eliminar: (id) => api.delete(`/users-company/cargos/${id}`)
};

export const userCompanyService = {
    getAll: (params = {}) => api.get('/users-company', { params }),
    getById: (id) => api.get(`/users-company/${id}`),
    create: (data) => api.post('/users-company', data),
    update: (id, data) => api.put(`/users-company/${id}`, data),
    delete: (id) => api.delete(`/users-company/${id}`),
    getGastoTotal: () => api.get('/users-company/gasto-total'),
    // Excel con la jefatura de cada empleado vigente y quién le sube el horario.
    exportarJefaturas: () => api.get('/users-company/export/jefaturas', { responseType: 'blob', timeout: 60000 }),
    // Excel de empleados con toda su información; params: estados ('activo,retirado'), campoFecha
    // (ingreso | retiro | registro), desde y hasta (AAAA-MM-DD). Solo RRHH y financiera (§56).
    exportarEmpleados: (params) => api.get('/users-company/export/empleados', { params, responseType: 'blob', timeout: 120000 }),
    // Personal con solo información laboral (Workforce, recursoshumanos §65); mismos params que exportarEmpleados.
    getPersonalLaboral: (params = {}) => api.get('/users-company/laboral', { params, timeout: 120000 }),
    exportarPersonalLaboral: (params = {}) => api.get('/users-company/laboral/export', { params, responseType: 'blob', timeout: 120000 }),
    getActivos: (id) => api.get(`/users-company/${id}/activos`),
    assignActivo: (id, activoId) => api.put(`/users-company/${id}/activos/${activoId}`),
    unassignActivo: (id, activoId) => api.delete(`/users-company/${id}/activos/${activoId}`),
    getRetiro: (id) => api.get(`/users-company/${id}/retiro`),
    // Historial de jefe inmediato: cambios de coordinador hechos por el jefe desde Equipo (backend asistencia.md §135).
    getCambiosCoordinador: (id) => api.get(`/users-company/${id}/cambios-coordinador`),
    registrarRetiro: (id, data) => api.post(`/users-company/${id}/retiro`, data),
    // Inhabilitado (backend migración 127, recursoshumanos §80): próximo a retirarse, avisa a sus jefes.
    inhabilitar: (id) => api.post(`/users-company/${id}/inhabilitar`),
    // Quitar el inhabilitado por error (§82): solo financiera.
    quitarInhabilitado: (id) => api.delete(`/users-company/${id}/inhabilitar`),
    actualizarRetiro: (id, data) => api.put(`/users-company/${id}/retiro`, data),
    reactivarEmpleado: (id) => api.delete(`/users-company/${id}/retiro`),
    previewImportExcel: (formData) => api.post('/users-company/import-excel/preview', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 }),
    commitImportExcel: (formData) => api.post('/users-company/import-excel/commit', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }),
    // Documentación del empleado y contrato y anexos (migración 088): PDF unificados de hasta 50 MB,
    // por eso la subida no tiene timeout y reporta el avance.
    getDocumentos: (id) => api.get(`/users-company/${id}/documentos`),
    subirDocumento: (id, tipo, archivo, onUploadProgress) => {
        const formData = new FormData();
        formData.append('archivo', archivo);
        return api.put(`/users-company/${id}/documentos/${tipo}`, formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 0, onUploadProgress });
    },
    descargarDocumento: (id, tipo) => api.get(`/users-company/${id}/documentos/${tipo}/archivo`, { responseType: 'blob', timeout: 0 }),
    eliminarDocumento: (id, tipo) => api.delete(`/users-company/${id}/documentos/${tipo}`),
    // Expediente documental (migración 097): carpetas 1.SELECCION … 6.NOVEDADES del empleado, con la
    // misma estructura que la carpeta compartida de Gestión Humana. En NOVEDADES va `subcarpeta` (INC, LNR…).
    getExpediente: (id) => api.get(`/users-company/${id}/expediente`),
    subirArchivoExpediente: (id, categoria, archivo, subcarpeta, onUploadProgress) => {
        const formData = new FormData();
        if (subcarpeta) formData.append('subcarpeta', subcarpeta);
        formData.append('archivo', archivo);
        return api.post(`/users-company/${id}/expediente/${categoria}`, formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 0, onUploadProgress });
    },
    descargarArchivoExpediente: (id, archivoId) => api.get(`/users-company/${id}/expediente/${archivoId}/archivo`, { responseType: 'blob', timeout: 0 }),
    eliminarArchivoExpediente: (id, archivoId) => api.delete(`/users-company/${id}/expediente/${archivoId}`)
};

// === SERVICIOS DE NOVEDADES RRHH ===
export const novedadRrhhService = {
    getAll: (params = {}) => api.get('/users-company/novedades', { params }),
    // Excel del consolidado con los mismos filtros de la pantalla (§57)
    exportar: (params = {}) => api.get('/users-company/novedades/export', { params, responseType: 'blob', timeout: 120000 }),
    getById: (id) => api.get(`/users-company/novedades/${id}`),
    create: (data) => api.post('/users-company/novedades', data),
    update: (id, data) => api.put(`/users-company/novedades/${id}`, data),
    delete: (id) => api.delete(`/users-company/novedades/${id}`),
    // Soportes documentales (PDF o imagen), uno por tipo de soporte que aplica a la novedad
    getSoportes: (id) => api.get(`/users-company/novedades/${id}/soportes`),
    subirSoporte: (id, tipoSoporteId, archivo) => {
        const formData = new FormData();
        formData.append('archivo', archivo);
        return api.post(`/users-company/novedades/${id}/soportes/${tipoSoporteId}`, formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 });
    },
    descargarSoporte: (id, tipoSoporteId) => api.get(`/users-company/novedades/${id}/soportes/${tipoSoporteId}/archivo`, { responseType: 'blob' }),
    eliminarSoporte: (id, tipoSoporteId) => api.delete(`/users-company/novedades/${id}/soportes/${tipoSoporteId}`),
    // Documento del expediente enlazado a la novedad por el cargue masivo (migración 098)
    descargarDocumentoExpediente: (id, archivoId) => api.get(`/users-company/novedades/${id}/expediente/${archivoId}/archivo`, { responseType: 'blob', timeout: 0 })
};

// === SERVICIOS DE TRASPASOS ===
export const traspasoService = {
    getAll: (params = {}) => api.get('/users-company/traspasos', { params }),
    // Excel con la búsqueda (q) y el rango por fecha de inicio (desde/hasta); Workforce sin salarios (§65).
    exportar: (params = {}) => api.get('/users-company/traspasos/export', { params, responseType: 'blob', timeout: 120000 }),
    getById: (id) => api.get(`/users-company/traspasos/${id}`),
    create: (data) => api.post('/users-company/traspasos', data),
    update: (id, data) => api.put(`/users-company/traspasos/${id}`, data),
    delete: (id) => api.delete(`/users-company/traspasos/${id}`),
    // Alertas (evaluación del encargo, retorno del trabajo en casa) y documentos por tipo (migración 070)
    getAlertas: () => api.get('/users-company/traspasos/alertas'),
    reenviarAlertaEvaluacion: (id) => api.post(`/users-company/traspasos/${id}/alertas/evaluacion`),
    getSoportes: (id) => api.get(`/users-company/traspasos/${id}/soportes`),
    subirSoporte: (id, tipoSoporteId, archivo) => {
        const formData = new FormData();
        formData.append('archivo', archivo);
        return api.post(`/users-company/traspasos/${id}/soportes/${tipoSoporteId}`, formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 });
    },
    descargarSoporte: (id, tipoSoporteId) => api.get(`/users-company/traspasos/${id}/soportes/${tipoSoporteId}/archivo`, { responseType: 'blob' }),
    eliminarSoporte: (id, tipoSoporteId) => api.delete(`/users-company/traspasos/${id}/soportes/${tipoSoporteId}`)
};

// === SERVICIOS DE PASIVO VACACIONAL ===
export const vacacionesService = {
    getAll: (params = {}) => api.get('/users-company/vacaciones', { params }),
    getById: (id) => api.get(`/users-company/vacaciones/${id}`),
    create: (data) => api.post('/users-company/vacaciones', data),
    update: (id, data) => api.put(`/users-company/vacaciones/${id}`, data),
    delete: (id) => api.delete(`/users-company/vacaciones/${id}`)
};

// Pasivo vacacional calculado (§58): fórmula del Excel de Gestión Humana + saldo inicial cargado del Excel
export const pasivoVacacionalService = {
    get: (params = {}) => api.get('/users-company/pasivo-vacacional', { params }),
    // Solo financiera (§58.2): descarga, ajuste del saldo inicial e historial de ajustes.
    exportar: (params = {}) => api.get('/users-company/pasivo-vacacional/export', { params, responseType: 'blob', timeout: 120000 }),
    ajustarSaldo: (empleadoId, datos) => api.put(`/users-company/pasivo-vacacional/${empleadoId}/saldo`, datos),
    ajustes: (empleadoId) => api.get(`/users-company/pasivo-vacacional/${empleadoId}/ajustes`)
};

// === CONTRATACIÓN DESDE HYDRA (RRHH) ===
// Lotes de candidatos que envía Hydra (reclutamiento). Ver conexionhydra.md §8 en el backend.
export const contratacionHydraService = {
    getLotes: (params = {}) => api.get('/contratacion-hydra/lotes', { params }),
    getLote: (id) => api.get(`/contratacion-hydra/lotes/${id}`),
    getCandidato: (id) => api.get(`/contratacion-hydra/candidatos/${id}`),
    guardarSeccion: (id, seccion, cambios) => api.put(`/contratacion-hydra/candidatos/${id}/secciones/${seccion}`, cambios),
    marcarVerificacion: (id, seccion, verificado) => api.put(`/contratacion-hydra/candidatos/${id}/secciones/${seccion}/verificacion`, { verificado }),
    descartar: (id, motivo) => api.post(`/contratacion-hydra/candidatos/${id}/descartar`, { motivo }),
    // simular=true hace todo el registro y lo revierte: devuelve errores o "se registrarían N".
    registrarLote: (id, { simular = false } = {}) => api.post(`/contratacion-hydra/lotes/${id}/registrar`, null, { params: simular ? { simular: 'true' } : {} }),
    getCatalogosMapeo: () => api.get('/contratacion-hydra/catalogos'),
    getMapeos: () => api.get('/contratacion-hydra/mapeos'),
    guardarMapeo: (data) => api.post('/contratacion-hydra/mapeos', data),
    getEnvios: (params = {}) => api.get('/contratacion-hydra/envios', { params }),
    reintentarEnvio: (id) => api.post(`/contratacion-hydra/envios/${id}/reintentar`),
    // Documentos que envía Hydra (migración 087): firmados y soportes de antecedentes.
    descargarDocumentoCandidato: (id, documentoId) => api.get(`/contratacion-hydra/candidatos/${id}/documentos/${documentoId}/archivo`, { responseType: 'blob' }),
    getDocumentosEmpleado: (usersCompanyId) => api.get(`/contratacion-hydra/empleados/${usersCompanyId}/documentos`),
    descargarDocumentoEmpleado: (usersCompanyId, documentoId) => api.get(`/contratacion-hydra/empleados/${usersCompanyId}/documentos/${documentoId}/archivo`, { responseType: 'blob' }),
    // Exámenes médicos (SST, migración 089): asistio | no_asistio | aprobado | no_aprobado.
    marcarExamen: (id, evento, nota) => api.post(`/contratacion-hydra/candidatos/${id}/examenes`, { evento, nota })
};

// === SERVICIOS DE DISEÑOS ===
export const disenoService = {
    getAll: (params = {}) => api.get('/disenos', { params }),
    getById: (id) => api.get(`/disenos/${id}`),
    getDisenadores: () => api.get('/disenos/disenadores'),
    create: (formData) => api.post('/disenos', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
    update: (id, formData) => api.put(`/disenos/${id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
    assign: (id, disenador_id) => api.put(`/disenos/${id}/assign`, { disenador_id }),
    setFechaEstimada: (id, fecha_estimada) => api.put(`/disenos/${id}/fecha-estimada`, { fecha_estimada }),
    complete: (id, nota) => api.put(`/disenos/${id}/complete`, { nota_completado: nota || null }),
    toggleEspera: (id) => api.put(`/disenos/${id}/espera`),
    return: (id, formData) => api.put(`/disenos/${id}/return`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
    getDevoluciones: (id) => api.get(`/disenos/${id}/devoluciones`),
    deleteImagen: (id, imagenId) => api.delete(`/disenos/${id}/imagenes/${imagenId}`),
    downloadImagenes: (id) => api.get(`/disenos/${id}/imagenes/download`, { responseType: 'blob' }),
    downloadEntregas: (id) => api.get(`/disenos/${id}/entregas/download`, { responseType: 'blob' }),
    uploadEntrega: (id, formData) => api.post(`/disenos/${id}/entregas`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
    replaceEntregas: (id, formData) => api.put(`/disenos/${id}/entregas/replace`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
    deleteEntrega: (id, archivoId) => api.delete(`/disenos/${id}/entregas/${archivoId}`),
    delete: (id) => api.delete(`/disenos/${id}`)
};

// === SERVICIOS DE ASISTENCIA ===
export const asistenciaService = {
    // Empleado (y director sobre sí mismo)
    getMiHorario: (params = {}) => api.get('/asistencia/mi-horario', { params }),
    getMiCalendario: (params = {}) => api.get('/asistencia/mi-calendario', { params }),
    getMiJornadaHoy: () => api.get('/asistencia/mi-jornada/hoy'),
    iniciarPausa: (tipo) => api.post('/asistencia/mi-jornada/pausa', { tipo }),
    finalizarPausa: () => api.post('/asistencia/mi-jornada/pausa/fin'),
    marcarSalida: () => api.post('/asistencia/mi-jornada/salida'),
    // Días en casa del staff (backend asistencia.md §164): entrada y salida en el portal.
    getMarcajeCasa: () => api.get('/asistencia/mi-jornada/casa'),
    marcarEntradaCasa: () => api.post('/asistencia/mi-jornada/casa/entrada'),
    marcarSalidaCasa: () => api.post('/asistencia/mi-jornada/casa/salida'),
    getTrazabilidad: (fecha) => api.get(`/asistencia/mi-jornada/${fecha}/trazabilidad`),
    getMisJornadas: (params = {}) => api.get('/asistencia/mis-jornadas', { params }),
    getMisEstadisticas: (params = {}) => api.get('/asistencia/mis-estadisticas', { params }),
    // Ajuste de la primera marcación del molinete (backend asistencia.md §118): por cargo; cualquier cédula, sin ella la suya (§118.1).
    getMiAjusteMolinete: () => api.get('/asistencia/mi-jornada/molinete/ajuste'),
    ajustarMiPrimeraMarcacion: (fecha, cedula) => api.post('/asistencia/mi-jornada/molinete/primera-marcacion', { fecha, ...(cedula ? { cedula } : {}) }),
    getMisHorasExtra: (params = {}) => api.get('/asistencia/mis-horas-extra', { params }),
    // Horas extra de su equipo y su centro de costo, solo consulta, para el coordinador (backend asistencia.md §147).
    getHorasExtraVistaEquipo: () => api.get('/asistencia/equipo/horas-extra'),
    // Consulta del equipo (§57): coordinadores, jefes de área y directores. { puede_ver, puede_gestionar }
    getPermisosEquipo: () => api.get('/asistencia/equipo/permisos'),
    // Historial de novedades de RRHH del equipo (§56)
    getNovedadesEquipo: (params = {}) => api.get('/asistencia/novedades-equipo', { params }),
    // Pasivo vacacional de su gente, solo en días (claude/modulo recursoshumanos.md §58.6).
    getPasivoEquipo: (params = {}) => api.get('/asistencia/pasivo-vacacional-equipo', { params }),
    // Retiros de Claro del equipo y su fecha de retiro en la Red Maestra (backend asistencia.md §59).
    getRetirosEquipo: (params = {}) => api.get('/asistencia/retiros-equipo', { params }),
    getRetirosEquipoPendientes: () => api.get('/asistencia/retiros-equipo/pendientes'),
    // Personal del equipo, solo información laboral, y su Excel (backend asistencia.md §115).
    getPersonalEquipo: () => api.get('/asistencia/personal-equipo'),
    descargarPersonalEquipo: () => api.get('/asistencia/personal-equipo/excel', { responseType: 'blob', timeout: 120000 }),
    // Coordinadores del jefe y cambio de coordinador, hoy o programado (backend asistencia.md §135).
    getCoordinadoresEquipo: () => api.get('/asistencia/coordinadores-equipo'),
    previsualizarCambioCoordinador: (datos) => api.post('/asistencia/coordinadores-equipo/previsualizar', datos),
    cambiarCoordinador: (datos) => api.post('/asistencia/coordinadores-equipo/cambiar', datos),
    cancelarCambiosCoordinador: (ids) => api.post('/asistencia/coordinadores-equipo/programados/cancelar', { ids }),
    registrarRetiroRm: (empleadoId, fecha) => api.put(`/asistencia/retiros-equipo/${empleadoId}/retiro-rm`, { fecha_retiro_rm: fecha || null }),
    // Campana: alertas de traspasos dirigidas a mí
    getMisAlertas: () => api.get('/asistencia/mis-alertas'),
    marcarAlertaLeida: (id) => api.post(`/asistencia/mis-alertas/${id}/leida`),
    // Notificaciones de asistencia de la campana (084: cambios de turno), a mi ficha o a mi usuario.
    getMisNotificaciones: () => api.get('/asistencia/mis-notificaciones'),
    // Empleados inhabilitados (recursoshumanos §80): ids y fecha, para el distintivo de histórico, horarios y hoy.
    getInhabilitados: () => api.get('/asistencia/inhabilitados'),
    marcarNotificacionLeida: (id) => api.post(`/asistencia/mis-notificaciones/${id}/leida`),
    marcarTodasNotificacionesLeidas: () => api.post('/asistencia/mis-notificaciones/leidas'),

    // Director de operaciones
    // Sin params: su equipo. { alcance: 'todas' } o { campania_id }: Director de Tecnología (backend §68).
    getEquipo: (params = {}) => api.get('/asistencia/equipo', { params }),
    getCampaniasEquipo: () => api.get('/asistencia/equipo/campanias'),
    getJornadasDe: (empleadoId, params = {}) => api.get(`/asistencia/equipo/${empleadoId}/jornadas`, { params }),
    getTrazabilidadDe: (empleadoId, fecha) => api.get(`/asistencia/equipo/${empleadoId}/jornada/${fecha}/trazabilidad`),
    getEstadisticasEquipo: (params = {}) => api.get('/asistencia/equipo/estadisticas', { params }),
    getResumenMensualEquipo: (periodo, params = {}) => api.get('/asistencia/equipo/resumen-mensual', { params: { periodo, ...params } }),
    // Excel día a día por empleado con la forma de la plantilla de Workforce (backend §141).
    exportarResumenMensualEquipo: (periodo, params = {}) => api.get('/asistencia/equipo/resumen-mensual/excel', { params: { periodo, ...params }, responseType: 'blob', timeout: 180000 }),
    registrarEventoManual: (jornadaId, data) => api.post(`/asistencia/equipo/jornada/${jornadaId}/evento`, data),

    getPlantillas: () => api.get('/asistencia/horarios/plantillas'),
    crearPlantilla: (data) => api.post('/asistencia/horarios/plantillas', data),
    actualizarPlantilla: (id, data) => api.put(`/asistencia/horarios/plantillas/${id}`, data),
    eliminarPlantilla: (id) => api.delete(`/asistencia/horarios/plantillas/${id}`),

    getHorarios: (params = {}) => api.get('/asistencia/horarios', { params }),
    // Cambios, intercambios, libres y horas extra de la semana, para la grilla de Horarios (§108).
    getMarcasHorarios: (params = {}) => api.get('/asistencia/horarios/marcas', { params }),
    // Horarios del equipo en solo consulta, para el coordinador (backend asistencia.md §146).
    // Plantilla de la malla del coordinador, solo descarga (§152): desde, hasta y coordinador_id opcional.
    descargarPlantillaMallaVistaEquipo: (params = {}) => api.get('/asistencia/equipo/horarios/malla/plantilla', { params, responseType: 'blob', timeout: 60000 }),
    getHorariosVistaEquipo: (params) => api.get('/asistencia/equipo/horarios', { params }),
    getMarcasHorariosVistaEquipo: (params) => api.get('/asistencia/equipo/horarios/marcas', { params }),
    // Quién no tiene horario en todas las campañas, solo para quien las consulta todas (Director de Tecnología, §123).
    getSinHorarioTodas: (params) => api.get('/asistencia/horarios/sin-horario', { params }),
    asignarHorarios: (data) => api.post('/asistencia/horarios', data),
    actualizarHorario: (id, data) => api.put(`/asistencia/horarios/${id}`, data),
    eliminarHorario: (id) => api.delete(`/asistencia/horarios/${id}`),
    // Plantilla de cargue de la malla con el equipo directo, una fila por persona y día (backend asistencia.md §75).
    descargarPlantillaMalla: (params = {}) => api.get('/asistencia/horarios/malla/plantilla', { params, responseType: 'blob', timeout: 60000 }),
    // Malla de horarios en Excel (backend asistencia.md §55): misma subida para la vista previa y para aplicar.
    previsualizarMalla: (archivo) => {
        const formData = new FormData();
        formData.append('archivo', archivo);
        return api.post('/asistencia/horarios/malla/previsualizar', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 });
    },
    aplicarMalla: (archivo) => {
        const formData = new FormData();
        formData.append('archivo', archivo);
        return api.post('/asistencia/horarios/malla/aplicar', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 });
    },

    // Horas extra (§51): el jefe las solicita por su equipo y las aprueba su director.
    solicitarHoraExtra: (data) => api.post('/asistencia/horas-extra/solicitar', data),
    previsualizarHoraExtra: (data) => api.post('/asistencia/horas-extra/previsualizar', data),
    // Solicitud masiva en Excel (backend asistencia.md §91): plantilla, vista previa y envío con el mismo archivo.
    descargarPlantillaHorasExtra: (params = {}) => api.get('/asistencia/horas-extra/excel/plantilla', { params, responseType: 'blob', timeout: 60000 }),
    previsualizarHorasExtraExcel: (archivo) => {
        const formData = new FormData();
        formData.append('archivo', archivo);
        return api.post('/asistencia/horas-extra/excel/previsualizar', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 });
    },
    enviarHorasExtraExcel: (archivo) => {
        const formData = new FormData();
        formData.append('archivo', archivo);
        return api.post('/asistencia/horas-extra/excel/enviar', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 });
    },
    getHorasExtraSolicitadas: (params = {}) => api.get('/asistencia/horas-extra/mias', { params }),
    getBandejaHorasExtra: (params = {}) => api.get('/asistencia/horas-extra', { params }),
    aprobarHoraExtra: (id, data) => api.put(`/asistencia/horas-extra/${id}/aprobar`, data),
    // Aprobar todas las pendientes que el director tiene en pantalla (§93): { ids, comentario? }.
    // Equipo del formulario de horas extra (§94): la gente que gestiona el jefe, con quién aprueba.
    getEquipoHorasExtra: () => api.get('/asistencia/horas-extra/equipo'),
    aprobarHorasExtraVarias: (data) => api.put('/asistencia/horas-extra/aprobar-varias', data),
    rechazarHoraExtra: (id, data) => api.put(`/asistencia/horas-extra/${id}/rechazar`, data),
    // El jefe cancela la que pidió mientras siga pendiente (§170).
    cancelarHoraExtra: (id) => api.put(`/asistencia/horas-extra/${id}/cancelar`),

    // Reporte mensual de horas extras del jefe: solo lectura, se llena solo (asistencia.md §32).
    getReporteHorasExtra: (periodo) => api.get('/asistencia/reporte-horas-extra', { params: { periodo } })
};

// Vista de horas extra (backend asistencia.md §170): una sola vista para todos los roles. El servidor decide el
// alcance y si hay dinero; los filtros van como listas separadas por coma.
export const vistaHorasExtraService = {
    getResumen: (params, config = {}) => api.get('/asistencia/horas-extra/vista/resumen', { params, ...config }),
    getGrupos: (params, config = {}) => api.get('/asistencia/horas-extra/vista/grupos', { params, ...config }),
    getEmpleados: (params, config = {}) => api.get('/asistencia/horas-extra/vista/empleados', { params, ...config }),
    getEmpleado: (id, params) => api.get(`/asistencia/horas-extra/vista/empleado/${id}`, { params }),
    exportar: (params) => api.get('/asistencia/horas-extra/vista/excel', { params, responseType: 'blob', timeout: 120000 })
};

// Cambios de turno (asistencia.md §50): el coordinador los pide para cualquier empleado y el jefe que
// gestiona a ese empleado los aprueba (el horario se reemplaza solo) o los rechaza con un motivo.
export const cambioTurnoService = {
    getPermisos: () => api.get('/asistencia/cambios-turno/permisos'),
    getEmpleados: () => api.get('/asistencia/cambios-turno/empleados'),
    getPlantillas: (empleadoId) => api.get('/asistencia/cambios-turno/plantillas', { params: { empleadoId } }),
    getHorarios: (empleados, desde, hasta) => api.get('/asistencia/cambios-turno/horarios', { params: { empleados: empleados.join(','), desde, hasta } }),
    solicitar: (data) => api.post('/asistencia/cambios-turno', data),
    getMias: () => api.get('/asistencia/cambios-turno/mias'),
    // Las de su centro de costo, solo consulta (§147).
    getDelCentro: () => api.get('/asistencia/cambios-turno/centro'),
    // Toda la traza del árbol del director, solo consulta (§176).
    getDelArbol: () => api.get('/asistencia/cambios-turno/arbol'),
    getBandeja: (params = {}) => api.get('/asistencia/cambios-turno/bandeja', { params }),
    aprobar: (id, data = {}) => api.put(`/asistencia/cambios-turno/${id}/aprobar`, data),
    aprobarVarias: (ids, comentario) => api.put('/asistencia/cambios-turno/aprobar-varias', { ids, comentario }, { timeout: 180000 }),
    rechazar: (id, data) => api.put(`/asistencia/cambios-turno/${id}/rechazar`, data),
    getTodas: (params = {}) => api.get('/asistencia/financiera/cambios-turno', { params }),
    exportarTodas: (params = {}) => api.get('/asistencia/financiera/cambios-turno/excel', { params, responseType: 'blob', timeout: 120000 })
};

// Rol financiera (asistencia.md §32): reporte de horas extras con dinero (en vivo) y trazabilidad
// de todos los empleados por campaña.
export const financieraService = {
    // `estado` (§124): pendiente | por_cumplir | cumplida | no_cumplida | rechazada; sin él, el reporte por empleado.
    getReporteHorasExtra: (periodo, campaniaId, estado) => api.get('/asistencia/financiera/reporte-horas-extra', { params: { periodo, ...(campaniaId ? { campania_id: campaniaId } : {}), ...(estado ? { estado } : {}) } }),
    // El mismo reporte en Excel; Workforce lo recibe sin dinero (§65). Con `estado`, solo las de ese estado.
    exportarReporteHorasExtra: (periodo, campaniaId, estado) => api.get('/asistencia/financiera/reporte-horas-extra/excel', { params: { periodo, ...(campaniaId ? { campania_id: campaniaId } : {}), ...(estado ? { estado } : {}) }, responseType: 'blob', timeout: 120000 }),
    getHome: (periodo) => api.get('/asistencia/financiera/home', { params: { periodo } }),
    getResumenMensual: (periodo, campaniaId) => api.get('/asistencia/financiera/resumen-mensual', { params: { periodo, ...(campaniaId ? { campania_id: campaniaId } : {}) } }),
    // Excel del histórico de asistencia del mes: campañas, empleados y días (financiera y Workforce, recursoshumanos §66).
    exportarResumenMensual: (periodo, campaniaId) => api.get('/asistencia/financiera/resumen-mensual/excel', { params: { periodo, ...(campaniaId ? { campania_id: campaniaId } : {}) }, responseType: 'blob', timeout: 180000 }),
    getCampanias: () => api.get('/asistencia/financiera/campanias'),
    getEmpleados: (campaniaId) => api.get('/asistencia/financiera/empleados', { params: campaniaId ? { campania_id: campaniaId } : {} }),
    // Asistencia en vivo de hoy de todos o de una campaña (asistencia.md §47).
    getEnVivo: (campaniaId) => api.get('/asistencia/financiera/en-vivo', { params: campaniaId ? { campania_id: campaniaId } : {} }),
    getTrazabilidad: (empleadoId, fecha) => api.get(`/asistencia/financiera/empleados/${empleadoId}/jornada/${fecha}/trazabilidad`)
};

// Horarios de Workforce (backend claude/modulo recursoshumanos.md §67): por campaña y centro de costo, con quién y
// cuándo los asignó; asigna a mano o con la malla en Excel y edita, de hoy en adelante.
const archivoForm = (archivo) => { const f = new FormData(); f.append('archivo', archivo); return f; };
export const workforceHorarioService = {
    getHorarios: (params) => api.get('/asistencia/workforce/horarios', { params }),
    // Excel de los horarios (§68): sin campania_id, todas las campañas. Máximo 31 días.
    // Quién no tiene horario (§70): por campaña, centro de costo y persona. Sin campania_id, todas. Máximo 31 días.
    getSinHorario: (params) => api.get('/asistencia/workforce/horarios/sin-horario', { params }),
    // Hora de entrada y salida del personal que se mide solo por biométrico (§136): desde, hasta y campania_id opcional.
    // Contratados que en el biométrico están en un departamento que no les corresponde, p. ej. VISITANTES (§150).
    // Estado biométrico (§151): departamento de ZKBio de cada empleado activo; campania_id y dias opcionales.
    getEstadoBiometrico: (params) => api.get('/asistencia/workforce/biometrico/estado', { params, timeout: 60000 }),
    getAlertasAreaBiometrico: () => api.get('/asistencia/workforce/biometrico/areas'),
    descargarEntradasBiometrico: (params) => api.get('/asistencia/workforce/biometrico/excel', { params, responseType: 'blob', timeout: 180000 }),
    // Conexiones de los agentes por día: AsisLock (primer login, último registro) y molinete (primera, última) (§138).
    descargarConexionesAgentes: (params) => api.get('/asistencia/workforce/agentes/conexiones/excel', { params, responseType: 'blob', timeout: 180000 }),
    descargarExcel: (params) => api.get('/asistencia/workforce/horarios/excel', { params, responseType: 'blob', timeout: 180000 }),
    getCentros: (campaniaId) => api.get('/asistencia/workforce/horarios/centros', { params: campaniaId ? { campania_id: campaniaId } : {} }),
    // Con días pasados se recalcula la asistencia (§78): puede tardar.
    asignar: (data) => api.post('/asistencia/workforce/horarios', data, { timeout: 180000 }),
    actualizar: (id, data) => api.put(`/asistencia/workforce/horarios/${id}`, data, { timeout: 60000 }),
    descargarPlantillaMalla: (params = {}) => api.get('/asistencia/workforce/horarios/malla/plantilla', { params, responseType: 'blob', timeout: 120000 }),
    previsualizarMalla: (archivo) => api.post('/asistencia/workforce/horarios/malla/previsualizar', archivoForm(archivo), { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 180000 }),
    aplicarMalla: (archivo) => api.post('/asistencia/workforce/horarios/malla/aplicar', archivoForm(archivo), { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 180000 }),
    // Avance de la consulta al biométrico (ZKBio) de los días pasados recién guardados (§155): el id viene en `biometrico`.
    getBiometricoDiasPasados: (id) => api.get(`/asistencia/workforce/horarios/biometrico/${id}`)
};

// Red Maestra (RM) de Claro: solo el admin (backend claude/modulo recursoshumanos.md §52).
export const redMaestraService = {
    listar: () => api.get('/red-maestra'),
    getEmpleado: (id) => api.get(`/red-maestra/${id}`),
    guardarFicha: (id, data) => api.put(`/red-maestra/${id}`, data),
    crearRequerimiento: (id, data) => api.post(`/red-maestra/${id}/requerimientos`, data),
    guardarRetiroRm: (id, fecha) => api.put(`/red-maestra/${id}/retiro-rm`, { fecha_retiro_rm: fecha || null }),
    ingresos: (params = {}) => api.get('/red-maestra/ingresos', { params }),
    retiros: (params = {}) => api.get('/red-maestra/retiros', { params }),
    // Bajas: histórico del Excel de bajas de la RM (§74).
    bajas: () => api.get('/red-maestra/bajas', { timeout: 60000 }),
    previewCargueBajas: (formData) => api.post('/red-maestra/bajas/cargue/preview', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 }),
    confirmarCargueBajas: (formData) => api.post('/red-maestra/bajas/cargue/confirmar', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }),
    actualizarRequerimiento: (reqId, data) => api.put(`/red-maestra/requerimientos/${reqId}`, data),
    eliminarRequerimiento: (reqId) => api.delete(`/red-maestra/requerimientos/${reqId}`),
    getOpciones: () => api.get('/red-maestra/opciones'),
    crearOpcion: (data) => api.post('/red-maestra/opciones', data),
    actualizarOpcion: (id, data) => api.put(`/red-maestra/opciones/${id}`, data),
    exportar: (params = {}) => api.get('/red-maestra/export', { params, responseType: 'blob', timeout: 60000 }),
    previewCargue: (formData) => api.post('/red-maestra/cargue/preview', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 }),
    confirmarCargue: (formData) => api.post('/red-maestra/cargue/confirmar', formData, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 })
};

// Empleados activos en la compañía vs. en Aware, por cédula (técnico de inventario). Los datos de
// Aware llegan por VoxPro, que puede tardar si tiene que volver a consultar los servidores.
export const awareAgentesService = {
    getCruce: (refrescar = false) => api.get('/aware-agentes/cruce', { params: refrescar ? { refrescar: 1 } : {}, timeout: 120000 }),
};

export default api;
