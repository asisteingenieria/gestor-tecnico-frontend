// Semanas de calendario (lunes a domingo) y estadística por días del histórico de asistencia (asistencia.md §105).
// Los días vienen del servidor: `dias` (los del mes) y `dias_fuera_mes` (los de la semana que cruza el mes, antes
// del 1 y después del último), con la misma regla de la grilla. Todo lo que cuenta es hasta hoy; un día que viene
// solo aparece como "programado" si ya tiene una novedad de asistencia aprobada.

const aFecha = (f) => new Date(`${f}T00:00:00Z`);
const aIso = (d) => d.toISOString().slice(0, 10);
const sumarDias = (f, n) => {
    const d = aFecha(f);
    d.setUTCDate(d.getUTCDate() + n);
    return aIso(d);
};
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (f) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}`;

export const esLunes = (fecha) => aFecha(fecha).getUTCDay() === 1;

/** Semanas (lunes a domingo) que tocan el mes 'AAAA-MM', con sus 7 fechas y las que caen dentro del mes. */
export function semanasDelMes(periodo) {
    const [a, m] = periodo.split('-').map(Number);
    const primero = `${periodo}-01`;
    const ultimo = aIso(new Date(Date.UTC(a, m, 0)));
    const semanas = [];
    for (let lunes = sumarDias(primero, -((aFecha(primero).getUTCDay() + 6) % 7)), n = 1; lunes <= ultimo; lunes = sumarDias(lunes, 7), n += 1) {
        const fechas = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
        const domingo = fechas[6];
        semanas.push({
            numero: n, lunes, domingo, fechas,
            enMes: fechas.filter((f) => f >= primero && f <= ultimo),
            etiqueta: `${fechaCorta(lunes)} – ${fechaCorta(domingo)}`
        });
    }
    return semanas;
}

// Cómo se reparte cada día (la torta y la tabla semanal). Colores sólidos de los de la grilla.
export const CATEGORIAS_DIA = [
    { id: 'puntual', label: 'Puntual', color: '#16a34a' },
    { id: 'tarde', label: 'Llegó tarde', color: '#f59e0b' },
    { id: 'ausente', label: 'Ausente', color: '#dc2626' },
    { id: 'novedad', label: 'Novedad RRHH', color: '#a8338f' },
    { id: 'descanso', label: 'Descanso', color: '#06b6d4' },
    { id: 'libre', label: 'Libre', color: '#7c3aed' },
    { id: 'pendiente', label: 'Sin cerrar', color: '#9ca3af' }
];

const TRABAJADO = new Set(['en_curso', 'en_pausa', 'finalizada']);

/** Categoría de un día pasado o de hoy (null si es un día que viene, programado). */
export function categoriaDia(dia) {
    if (dia.estado === 'novedad') return 'novedad';
    if (dia.estado === 'descanso') return dia.libre ? 'libre' : 'descanso';
    if (dia.estado === 'ausente') return 'ausente';
    if (TRABAJADO.has(dia.estado)) return dia.minutos_tarde > 0 ? 'tarde' : 'puntual';
    if (dia.estado === 'pendiente') return 'pendiente';
    return null;
}

/** Conteos y tiempos de una lista de días, hasta `hoy`. Los que vienen con novedad aprobada cuentan en `programados`. */
export function estadisticaDias(dias, hoy) {
    const r = {
        ...Object.fromEntries(CATEGORIAS_DIA.map((c) => [c.id, 0])),
        dias_trabajados: 0, minutos_trabajados: 0, minutos_extra: 0, minutos_tarde: 0, segundos_tarde: 0,
        cambios_turno: 0, programados: 0, novedades_proximas: 0
    };
    for (const d of dias) {
        if (d.fecha > hoy) {
            if (d.novedad_asistencia) r.programados += 1;
            // Novedad de RRHH que viene (vacaciones de la próxima semana, §166): se ve, no cuenta.
            if (d.estado === 'novedad') r.novedades_proximas += 1;
            continue;
        }
        const categoria = categoriaDia(d);
        if (categoria) r[categoria] += 1;
        if (TRABAJADO.has(d.estado)) {
            r.dias_trabajados += 1;
            r.minutos_trabajados += Number(d.minutos_trabajados) || 0;
            r.minutos_extra += Number(d.minutos_extra) || 0;
            r.minutos_tarde += Number(d.minutos_tarde) || 0;
            r.segundos_tarde += Number(d.segundos_tarde) || 0;
        }
        if (d.novedad_asistencia?.tipo === 'cambio_turno') r.cambios_turno += 1;
    }
    r.puntualidad = r.dias_trabajados > 0 ? Math.round((r.puntual / r.dias_trabajados) * 100) : null;
    return r;
}

/** Suma de varias estadísticas (p. ej. las personas de un centro de costo). */
export function sumarEstadisticas(lista) {
    const total = estadisticaDias([], '');
    for (const e of lista) for (const k of Object.keys(total)) if (k !== 'puntualidad') total[k] += e[k] || 0;
    total.puntualidad = total.dias_trabajados > 0 ? Math.round((total.puntual / total.dias_trabajados) * 100) : null;
    return total;
}

/** Todos los días de una persona: los del mes y los de la semana que cruza el mes. */
export const diasConSemanas = (empleado) => [...(empleado.dias_fuera_mes || []), ...(empleado.dias || [])];

/** Los días de una persona que caen en la semana (o en el mes, si `semana` es null). */
export const diasDeSemana = (empleado, semana) => (semana
    ? diasConSemanas(empleado).filter((d) => d.fecha >= semana.lunes && d.fecha <= semana.domingo)
    : empleado.dias || []);

export const horas = (min) => `${((Number(min) || 0) / 60).toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`;
