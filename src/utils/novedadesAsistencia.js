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
