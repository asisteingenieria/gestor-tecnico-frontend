// Utilidades compartidas por las pantallas de la Red Maestra.

// Tipo de personal (backend utils/redMaestra.tipoPersonal, por cargo).
export const TIPOS_PERSONAL = {
    agente: { plural: 'Agentes', singular: 'Agente' },
    coordinador: { plural: 'Coordinadores', singular: 'Coordinador' },
    backoffice: { plural: 'Backoffice', singular: 'Backoffice' },
    otro: { plural: 'Otros (staff)', singular: 'Staff' }
};

// La RM escribe la cédula de ciudadanía como "CEDULA"; los demás documentos con su código.
export const documentoRM = (codigo) => (codigo === 'CC' ? 'CEDULA' : codigo || '—');

// Normaliza para buscar sin tildes ni mayúsculas.
export const plano = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Hoy en Bogotá como 'YYYY-MM-DD' (para el máximo de los selectores de fecha).
export const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

// Acción en la Red Maestra de un retiro o un ingreso (backend utils/redMaestraBajas.accionRM, §74).
export const ACCIONES_RM = {
    falta: { texto: 'Falta acción', clase: 'ai-badge--danger', orden: 0 },
    en_tramite: { texto: 'En trámite', clase: 'ai-badge--warning', orden: 1 },
    hecha: { texto: 'Hecha', clase: 'ai-badge--success', orden: 2 },
    // Baja del Excel sin ficha en RRHH: solo histórico, sin acción en la RM (§74.5).
    historico: { texto: 'Histórico', clase: 'ai-badge--neutral', orden: 3 },
    // §74.6: los agentes de Pymes los gestiona el especialista, no la encargada de la RM.
    especialista: { texto: 'Escalado a especialista', clase: 'ai-badge--info', orden: 4 },
    // §74.6: observación de NUNCA / FRAUDE. Se ve en el historial, pero no se gestiona en la RM.
    no_gestionable: { texto: 'No se gestiona', clase: 'ai-badge--neutral', orden: 5 }
};

// Explicación de cada gestión especial (§74.6), para los títulos y el panel del agente.
export const GESTION_RM_AYUDA = {
    especialista: 'Agente de Pymes: lo gestiona el especialista, no la encargada de la Red Maestra.',
    no_gestionable: 'Tiene una observación de NUNCA o FRAUDE: no se gestiona en la Red Maestra. Se puede consultar, pero no registrar nada.'
};

// Fecha 'YYYY-MM-DD' como la escribe la plantilla: dd/mm/aaaa.
export const fechaDMA = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : (iso || ''));

// Nombre del mes en curso en Bogotá: "diciembre de 2026".
export const mesEnCurso = () => new Date().toLocaleDateString('es-CO', { timeZone: 'America/Bogota', month: 'long', year: 'numeric' });
