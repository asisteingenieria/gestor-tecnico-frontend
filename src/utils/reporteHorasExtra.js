// Reporte mensual de horas extras (asistencia.md §32). Se llena solo con las horas aprobadas; el
// dinero lo calcula el backend (solo para financiera). Las columnas son las del antiguo Excel
// "FORMATO REPORTE DE HORAS EXTRAS V.3".

export const CLASES_HORAS = [
    { campo: 'recargo_nocturno', label: 'Recargo nocturno', corto: 'Rec. noct.' },
    { campo: 'extras_diurnas', label: 'Extras diurnas', corto: 'Ext. diurnas' },
    { campo: 'extras_nocturnas', label: 'Extras nocturnas', corto: 'Ext. noct.' },
    { campo: 'dominicales_festivas', label: 'Dominicales / festivas (90%)', corto: 'Dom./fest. 90%' },
    { campo: 'extras_dominicales_festivas', label: 'Extras dominicales / festivas (115%)', corto: 'Ext. dom. 115%' },
    { campo: 'extras_nocturnas_dominicales_festivas', label: 'Extra nocturna dominical / festiva (165%)', corto: 'Ext. noct. dom. 165%' }
];

// Opciones de clase para cuando el jefe ajusta la clasificación al aprobar, o asigna una hora extra
// directa. El agente ya no la elige: el servidor clasifica su franja (migración 074).
export const OPCIONES_CLASE = CLASES_HORAS.map((c) => ({ value: c.campo, label: c.label }));

// Etiqueta corta de una clase (para mostrar los tramos que calculó el servidor).
const ETIQUETA_CORTA = Object.fromEntries(CLASES_HORAS.map((c) => [c.campo, c.corto]));
export const etiquetaClase = (campo) => ETIQUETA_CORTA[campo] || campo;

export const formatearHoras = (h) => (Number(h) || 0).toLocaleString('es-CO', { maximumFractionDigits: 2 });

export const formatearPesos = (n) => (Number(n) || 0).toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

// Mes actual y anterior en hora de Colombia, como 'AAAA-MM'.
export function periodoActual() {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }).slice(0, 7);
}

export function periodoAnterior(periodo = periodoActual()) {
    const [a, m] = periodo.split('-').map(Number);
    return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
}

export function nombrePeriodo(periodo) {
    if (!periodo) return '';
    const [a, m] = periodo.split('-').map(Number);
    const texto = new Date(Date.UTC(a, m - 1, 1)).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Cumplimiento de cada hora extra aprobada (asistencia.md §113): el reporte cuenta lo cumplido entre la entrada y el
// último registro del día, y solo cuando la franja ya terminó.
export const CUMPLIMIENTO = {
    cumplio: { label: 'Cumplió', badge: 'ai-badge--success' },
    parcial: { label: 'Parcial', badge: 'ai-badge--warning' },
    no_cumplio: { label: 'No cumplió', badge: 'ai-badge--danger' },
    programada: { label: 'Programada', badge: 'ai-badge--info' },
    sin_franja: { label: 'Sin franja', badge: 'ai-badge--neutral' },
    // Domingo de la malla cuya jornada nunca se cerró (§125): no se paga hasta cerrarla.
    abierta: { label: 'Sin cerrar', badge: 'ai-badge--warning' }
};

// 70 → '1 h 10 min'; 120 → '2 h'; 45 → '45 min'; 0 → '0 min'.
export function formatearMinutos(minutos) {
    const m = Math.max(0, Math.round(Number(minutos) || 0));
    const h = Math.floor(m / 60);
    const resto = m % 60;
    if (h === 0) return `${resto} min`;
    return resto === 0 ? `${h} h` : `${h} h ${resto} min`;
}

// '2026-12-04' → '04/12'.
export const diaMes = (fecha) => (fecha ? `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}` : '');

// Qué pasó con una hora extra, en una línea: 'Parcial · 1 h 10 min de 2 h · último registro 18:10:40'.
export function textoCumplimiento(h) {
    const estado = CUMPLIMIENTO[h.estado]?.label || h.estado;
    const partes = [estado];
    const pagados = h.minutos_pagados ?? h.minutos_cumplidos;
    if (h.estado === 'parcial' || (h.estado === 'cumplio' && h.minutos_cumplidos < h.minutos_aprobados)) {
        partes.push(`${formatearMinutos(h.minutos_cumplidos)} de ${formatearMinutos(h.minutos_aprobados)}`);
        partes.push(`se paga ${formatearMinutos(pagados)}`);
    } else if (h.estado === 'no_cumplio' && h.minutos_cumplidos > 0) {
        partes.push(`${formatearMinutos(h.minutos_cumplidos)} de ${formatearMinutos(h.minutos_aprobados)}, no alcanza el mínimo: no se paga`);
    } else partes.push(formatearMinutos(h.minutos_aprobados));
    if ((h.estado === 'parcial' || h.estado === 'no_cumplio' || h.estado === 'cumplio') && h.ultimo_registro) {
        const origen = { molinete: 'molinete', asislock: 'AsisLock', empleado: 'portal', intranet: 'intranet', director: 'ajuste del jefe' }[h.ultimo_origen];
        partes.push(`último registro ${h.ultimo_registro}${origen ? ` (${origen})` : ''}`);
    }
    if (h.estado === 'no_cumplio' && !h.ultimo_registro) partes.push('sin registros ese día');
    return partes.join(' · ');
}
