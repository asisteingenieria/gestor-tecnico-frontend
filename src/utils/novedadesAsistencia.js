// Novedades de RRHH en las pantallas de asistencia del equipo (backend: asistencia.md §71). El servidor manda
// en cada persona `novedad = { id, tipo, desde, hasta, cubre_dia }` (Hoy) y en cada día del histórico.

const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Estados en que la persona sí está trabajando o ya trabajó hoy: la novedad se muestra, pero no la reemplaza.
const TRABAJANDO = new Set(['en_curso', 'en_pausa', 'finalizada']);

/** Nombre corto del tipo para la pastilla: "Incapacidad", "Vacaciones", "Licencia remunerada"… */
export function etiquetaNovedad(tipo) {
    const t = normalizar(tipo);
    if (t.startsWith('incapacidad')) return 'Incapacidad';
    if (t.startsWith('suspension')) return 'Suspensión';
    if (t.startsWith('horas de votacion')) return 'Votación';
    if (t.startsWith('dia de la familia')) return 'Día de la familia';
    if (t.startsWith('vacaciones')) return 'Vacaciones';
    const limpio = String(tipo || 'Novedad').trim().toLowerCase();
    return limpio.charAt(0).toUpperCase() + limpio.slice(1);
}

const fechaCorta = (f) => {
    const [, m, d] = String(f).split('-');
    return `${d}/${m}`;
};

/** "Incapacidades origen comun 1- 2 días · del 10/11 al 11/11" */
export function tituloNovedad(novedad) {
    if (!novedad) return '';
    const rango = novedad.desde === novedad.hasta
        ? `el ${fechaCorta(novedad.desde)}`
        : `del ${fechaCorta(novedad.desde)} al ${fechaCorta(novedad.hasta)}`;
    const parcial = novedad.cubre_dia ? '' : ' · no cubre el día completo';
    return `Novedad de RRHH: ${novedad.tipo} · ${rango}${parcial}`;
}

/** ¿Hoy no vino por una novedad que cubre el día? (si está trabajando, no). */
export function noAsistioPorNovedad(emp) {
    return !!emp?.novedad?.cubre_dia && !TRABAJANDO.has(emp.estado);
}

// Novedad de asistencia aprobada que dejó el horario de un día (backend `novedad_asistencia`, asistencia.md §103.2):
// { tipo: 'cambio_turno' | 'libre', id, hora_entrada, hora_salida }.
export const COLOR_CAMBIO_TURNO = '#2563eb';

/** "Cambio de turno #4 aprobado · 10:00–17:30" o "Libre #9 aprobado". */
export function textoNovedadAprobada(n) {
    if (!n) return '';
    if (n.tipo === 'libre') return `Libre #${n.id} aprobado`;
    return `Cambio de turno #${n.id} aprobado${n.hora_entrada ? ` · ${n.hora_entrada}–${n.hora_salida}` : ''}`;
}

/** { tipo, id } si las notas del horario son las que deja una novedad aprobada ("Cambio de turno #7", "Libre #12"). */
export function novedadDelHorario(notas) {
    const m = /^(Cambio de turno|Libre) #(\d+)/.exec(String(notas || ''));
    return m ? { tipo: m[1] === 'Libre' ? 'libre' : 'cambio_turno', id: Number(m[2]) } : null;
}

// --- Marcas de la grilla de Horarios del jefe (backend asistencia.md §108) ---------------------------------------
// { cambios: [{ id, tipo: 'cambio_horario'|'intercambio'|'libre', estado, users_company_id, fecha, nuevo, anterior, con,
//   motivo }], horas_extra: [{ id, users_company_id, fecha, estado, hora_inicio, hora_fin, minutos, clases, motivo }] }
export const COLOR_INTERCAMBIO = '#0d9488';
export const COLOR_LIBRE = '#7c3aed';
export const COLOR_PENDIENTE = '#d97706';
export const COLOR_HORA_EXTRA = '#c2410c';

const CLASE_HORA_EXTRA = {
    recargo_nocturno: 'Recargo nocturno',
    extras_diurnas: 'Extra diurna',
    extras_nocturnas: 'Extra nocturna',
    dominicales_festivas: 'Dominical / festivo 90 %',
    extras_dominicales_festivas: 'Extra dominical / festiva 115 %',
    extras_nocturnas_dominicales_festivas: 'Extra nocturna dominical / festiva 165 %'
};

/** 90 → "1 h 30 min"; 120 → "2 h"; 45 → "45 min". */
export function duracion(min) {
    const m = Math.max(0, Math.round(Number(min) || 0));
    const h = Math.floor(m / 60);
    const r = m % 60;
    if (!h) return `${r} min`;
    return r ? `${h} h ${r} min` : `${h} h`;
}

/** "HARRISON STEVEN DURAN LOSADA" → "Harrison Duran". */
export function nombreCorto(nombre) {
    const p = String(nombre || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
    if (p.length >= 4) return `${p[0]} ${p[2]}`;
    if (p.length === 3) return `${p[0]} ${p[1]}`;
    return p.join(' ');
}

const turnoTexto = (t) => (!t ? 'sin horario' : t.descanso ? 'descanso' : `${t.entrada}–${t.salida}`);
const TIPO_CAMBIO = { cambio_horario: 'Cambio de turno', intercambio: 'Intercambio', libre: 'Libre' };

/** Color del borde de la celda según la novedad de asistencia. */
export function colorCambio(c) {
    if (!c) return null;
    if (c.estado === 'pendiente') return COLOR_PENDIENTE;
    if (c.tipo === 'intercambio') return COLOR_INTERCAMBIO;
    if (c.tipo === 'libre') return COLOR_LIBRE;
    return COLOR_CAMBIO_TURNO;
}

/** Texto corto dentro de la celda: "⇄ con Luis Gil", "Cambio aprobado #7", "Pendiente: libre". */
export function etiquetaCambio(c) {
    if (c.estado === 'pendiente') {
        if (c.tipo === 'intercambio') return `Pendiente: ⇄ con ${nombreCorto(c.con?.nombre) || 'otra persona'}`;
        if (c.tipo === 'libre') return 'Pendiente: libre';
        return `Pendiente: ${turnoTexto(c.nuevo)}`;
    }
    if (c.tipo === 'intercambio') return `⇄ con ${nombreCorto(c.con?.nombre) || 'otra persona'}`;
    if (c.tipo === 'libre') return `Aprobado #${c.id}`;
    return `Cambio aprobado #${c.id}`;
}

/** Detalle para el tooltip. */
export function tituloCambio(c) {
    const estado = c.estado === 'pendiente' ? 'pendiente de aprobación' : 'aprobado';
    const lineas = [`${TIPO_CAMBIO[c.tipo] ?? 'Novedad'} #${c.id} ${estado}`];
    if (c.tipo === 'intercambio') {
        lineas.push(`Con ${nombreCorto(c.con?.nombre) || 'otra persona'}: toma su turno ${turnoTexto(c.nuevo)}`);
    } else if (c.tipo !== 'libre') {
        lineas.push(`Turno nuevo: ${turnoTexto(c.nuevo)}`);
    }
    lineas.push(`Antes: ${turnoTexto(c.anterior)}`);
    if (c.motivo) lineas.push(`Motivo: ${c.motivo}`);
    return lineas.join('\n');
}

/** "+2 h extra" o "+1 h 30 min extra (pend.)". */
export function etiquetaHoraExtra(h) {
    return `+${duracion(h.minutos)} extra${h.estado === 'pendiente' ? ' (pend.)' : ''}`;
}

export function tituloHoraExtra(h) {
    const lineas = [`Hora extra #${h.id} ${h.estado === 'pendiente' ? 'pendiente de aprobación' : 'aprobada'}`];
    if (h.hora_inicio) lineas.push(`${h.hora_inicio}–${h.hora_fin} · ${duracion(h.minutos)}`);
    for (const c of h.clases ?? []) lineas.push(`${CLASE_HORA_EXTRA[c.clase] ?? c.clase}: ${duracion(c.minutos)}`);
    if (h.motivo) lineas.push(`Motivo: ${h.motivo}`);
    return lineas.join('\n');
}
