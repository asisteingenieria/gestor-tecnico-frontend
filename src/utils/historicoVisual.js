// Cómo se pinta cada día y cada semana cerrada del histórico de asistencia (asistencia.md §106, kit de diseño).
// Lógica pura, sin React ni DOM: la prueban tests/historicoVisual.test.js. Los imports llevan `.js` para que
// también los resuelva node en las pruebas.
import { etiquetaNovedad } from './novedadesAsistencia.js';
import { estadisticaDias, sumarEstadisticas, diasDeSemana } from './historicoSemanas.js';
import { tardeExacto } from './llegadaAsistencia.js';

// Novedades de RRHH con nombre conocido: texto completo y abreviado. Las demás, "Novedad" / "Nov.".
const NOVEDADES = {
    Incapacidad: 'Incap.',
    Vacaciones: 'Vac.',
    Licencia: 'Lic.',
    'Suspensión': 'Susp.'
};

/** { completo, abreviado } del tipo de novedad de RRHH ("Incapacidades origen común…" → Incapacidad / Incap.). */
export function novedadCorta(tipo) {
    let completo = etiquetaNovedad(tipo);
    if (completo.startsWith('Licencia')) completo = 'Licencia';
    if (NOVEDADES[completo]) return { completo, abreviado: NOVEDADES[completo] };
    return { completo: 'Novedad', abreviado: 'Nov.' };
}

const TRABAJANDO = new Set(['en_curso', 'en_pausa']);

const hm = (h) => (h ? String(h).slice(0, 5) : null);

/**
 * Las dos líneas de la pastilla en una columna ancha (kit final, §109): estado arriba y detalle abajo
 * ("Puntual" / "Entró 07:56", "Tarde · +5 min 13 s" / "Entró 08:05:13", "Ausente" / "Sin ingreso"). Sin la hora de
 * entrada no se inventa: la segunda línea queda vacía. Un cambio de turno aprobado manda en la segunda línea.
 */
function dosLineas(dia, v) {
    const cambio = dia?.novedad_asistencia;
    const conCambio = cambio?.tipo === 'cambio_turno' ? `Cambio aprobado #${cambio.id}` : null;
    const entro = (conSegundos) => (dia?.hora_entrada ? `Entró ${conSegundos ? dia.hora_entrada : hm(dia.hora_entrada)}` : null);
    switch (v.estilo) {
        case 'puntual': return { linea1: 'Puntual', linea2: conCambio ?? entro(false) };
        case 'tarde': return { linea1: `Tarde · +${tardeExacto(dia.segundos_tarde, dia.minutos_tarde)}`, linea2: conCambio ?? entro(true) };
        case 'turno': return { linea1: v.tarde ? '▲ En turno' : 'En turno', linea2: conCambio ?? entro(v.tarde) };
        case 'ausente': return { linea1: 'Ausente', linea2: 'Sin ingreso' };
        case 'novedad': return { linea1: v.completo, linea2: 'Novedad RRHH' };
        case 'libre': return { linea1: 'Libre', linea2: 'Aprobado' };
        case 'cambio': return { linea1: 'Cambio', linea2: cambio?.hora_entrada ? `${hm(cambio.hora_entrada)}–${hm(cambio.hora_salida)}` : null };
        default: return { linea1: v.completo, linea2: null };
    }
}

/**
 * Estado visual de un día: `estilo` (clase CSS hist-est--<estilo>), el texto completo y el abreviado, la etiqueta
 * larga (tooltip), si se trabajó con un cambio de turno aprobado (`conCambio`, borde azul) y las dos líneas de la
 * columna ancha (`linea1`, `linea2`).
 */
export function estadoVisual(dia) {
    const v = estadoBase(dia);
    if (!dia) return { ...v, linea1: v.completo, linea2: null, hora: null };
    // Hora de llegada (HH:MM) para la columna angosta (§143): solo en los días trabajados.
    const hora = ['puntual', 'tarde', 'turno'].includes(v.estilo) ? hm(dia.hora_entrada) : null;
    return { ...v, ...dosLineas(dia, v), hora };
}

function estadoBase(dia) {
    if (!dia) return { estilo: 'vacio', completo: '—', abreviado: '—', label: 'Sin jornada' };
    // Antes de su fecha de ingreso (backend §167): todavía no trabajaba aquí; no es "sin horario".
    if (dia.estado === 'antes_ingreso') return { estilo: 'ingreso', completo: 'No vinculado', abreviado: 'No vinc.', minimo: 'N/V', label: 'Todavía no había ingresado' };
    if (dia.estado === 'programado') {
        // Día que viene con una novedad de asistencia aprobada.
        if (dia.novedad_asistencia?.tipo === 'libre') return { estilo: 'libre', completo: 'Libre', abreviado: 'Libre', label: 'Libre aprobado' };
        return { estilo: 'cambio', completo: 'Cambio', abreviado: 'Camb.', label: 'Cambio de turno aprobado' };
    }
    if (dia.estado === 'novedad') {
        const n = novedadCorta(dia.novedad?.tipo);
        return { estilo: 'novedad', ...n, label: `Novedad RRHH${dia.novedad?.tipo ? ` · ${dia.novedad.tipo}` : ''}${dia.proxima ? ' · programada' : ''}` };
    }
    if (dia.estado === 'descanso') {
        return dia.libre
            ? { estilo: 'libre', completo: 'Libre', abreviado: 'Libre', label: 'Libre aprobado' }
            : { estilo: 'descanso', completo: 'Descanso', abreviado: 'Desc.', label: 'Descanso de la malla' };
    }
    if (dia.estado === 'ausente') return { estilo: 'ausente', completo: 'Ausente', abreviado: 'Aus.', label: 'Ausente' };
    if (dia.estado === 'pendiente') return { estilo: 'pendiente', completo: 'Sin cerrar', abreviado: 'S/C', label: 'Pendiente · sin cerrar' };
    const tarde = Number(dia.minutos_tarde) > 0;
    if (TRABAJANDO.has(dia.estado)) {
        return {
            estilo: 'turno', tarde,
            completo: tarde ? '▲ En turno' : 'En turno', abreviado: tarde ? '▲ Turno' : 'Turno', minimo: tarde ? '▲ Tur.' : 'Turno',
            label: tarde ? 'En turno · llegó tarde' : 'En turno · llegó puntual'
        };
    }
    const conCambio = dia.novedad_asistencia?.tipo === 'cambio_turno';
    const marca = conCambio ? ' ⇄' : '';
    return tarde
        ? { estilo: 'tarde', conCambio, completo: `Tarde${marca}`, abreviado: `Tarde${marca}`, minimo: 'Tarde', label: `Llegó tarde${conCambio ? ' · con cambio de turno' : ''}` }
        : { estilo: 'puntual', conCambio, completo: `Puntual${marca}`, abreviado: `Punt.${marca}`, minimo: 'Punt.', label: `Puntual${conCambio ? ' · con cambio de turno' : ''}` };
}

/** Desde este ancho (px) la pastilla lleva dos líneas (estado y detalle). */
export const ANCHO_DOS_LINEAS = 110;

/**
 * Las líneas de la pastilla según el ancho: dos desde 110 px ("Puntual" / "Entró 07:58"); más angosta, el estado
 * completo o abreviado y, debajo, la hora de llegada si se trabajó ese día (§143), para todos los que ven el histórico.
 */
export function lineasDia(visual, ancho) {
    if (ancho >= ANCHO_DOS_LINEAS) return [visual.linea1, visual.linea2].filter(Boolean);
    return [textoQueCabe(visual, ancho), visual.hora].filter(Boolean);
}

/** "Laura Gómez Pérez" → "LG". */
export function iniciales(nombre) {
    const p = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    if (p.length === 0) return '·';
    const segunda = p.length >= 3 ? p[p.length >= 4 ? 2 : 1] : p[1];
    return `${p[0][0]}${segunda ? segunda[0] : ''}`.toUpperCase();
}

/** Ancho (px) que necesita un texto completo en la celda: unos 64 px, 72 para "Incapacidad" o "Vacaciones". */
export const anchoNecesario = (texto) => Math.max(64, Math.ceil(String(texto).length * 6.2 + 4));

/** Por debajo de este ancho (px) la celda es estrecha: letra de 9,5 px y el texto mínimo. */
export const ANCHO_ESTRECHO = 40;

/**
 * El texto del día que cabe en una columna de `ancho` px: el completo si cabe, si no el abreviado y, en una celda
 * estrecha (columnas de 38 px), el mínimo ("▲ Tur.", y sin "⇄": el borde ya marca el cambio de turno). Nunca se corta.
 */
export function textoQueCabe(visual, ancho) {
    if (ancho >= anchoNecesario(visual.completo)) return visual.completo;
    if (ancho >= ANCHO_ESTRECHO) return visual.abreviado;
    return visual.minimo ?? visual.abreviado;
}

/** Gravedad para el color de una semana cerrada: lo más grave manda. */
export const GRAVEDAD = ['ausente', 'tarde', 'novedad', 'puntual', 'descanso', 'libre', 'pendiente'];

/**
 * Resumen de una semana cerrada de una persona: el estilo de lo más grave y una o dos líneas de texto
 * ("2 aus." / "1 tarde", "7 incap.", "5 punt."). Sin datos, un bloque suave con "·" (kit final, §109); una semana que
 * todavía no llega, sus programados si los tiene.
 */
export function resumenSemanaCerrada(dias, hoy, futura) {
    const est = estadisticaDias(dias, hoy);
    // Semana entera antes de su ingreso (§167).
    if (dias.length > 0 && dias.every((d) => d.estado === 'antes_ingreso')) return { estilo: 'ingreso', lineas: ['No vinc.'], est };
    if (futura) {
        if (est.programados > 0) return { estilo: 'cambio', lineas: [`${est.programados} prog.`], est };
        if (est.novedades_proximas > 0) {
            // Semana que viene con novedades de RRHH (§166): "5 vac." si son del mismo tipo, si no "5 nov.".
            const tipos = new Set(dias.filter((d) => d.fecha > hoy && d.estado === 'novedad').map((d) => novedadCorta(d.novedad?.tipo).abreviado));
            const abrev = tipos.size === 1 ? [...tipos][0].toLowerCase() : 'nov.';
            return { estilo: 'novedad', lineas: [`${est.novedades_proximas} ${abrev}`], est };
        }
        return { estilo: 'suave', lineas: ['·'], est };
    }
    if (est.ausente > 0 && est.tarde > 0) return { estilo: 'ausente', lineas: [`${est.ausente} aus.`, `${est.tarde} tarde`], est };
    const id = GRAVEDAD.find((c) => est[c] > 0);
    if (!id) return { estilo: 'suave', lineas: ['·'], est };
    const n = est[id];
    const textos = {
        ausente: 'aus.', tarde: 'tarde', puntual: 'punt.', descanso: 'desc.', libre: 'libre', pendiente: 'S/C',
        novedad: (() => {
            // Si todas las novedades de la semana son del mismo tipo, su abreviatura ("incap."); si no, "nov.".
            const tipos = new Set(dias.filter((d) => d.fecha <= hoy && d.estado === 'novedad').map((d) => novedadCorta(d.novedad?.tipo).abreviado));
            return tipos.size === 1 ? [...tipos][0].toLowerCase() : 'nov.';
        })()
    };
    return { estilo: id, lineas: [`${n} ${textos[id]}`], est };
}

/** Mínimo del eje Y de la línea de puntualidad: la decena inferior al valor más bajo, menos 10, sin bajar de 0. */
export function minimoEjePuntualidad(valores) {
    const conDato = valores.filter((v) => v != null);
    if (conDato.length === 0) return 0;
    return Math.max(0, Math.floor(Math.min(...conDato) / 10) * 10 - 10);
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** "Noviembre 2026", sin depender del idioma del navegador. */
export function nombreMes(periodo) {
    const [a, m] = String(periodo).split('-').map(Number);
    return `${MESES[m - 1]} ${a}`;
}

/** El mes anterior o el siguiente ('AAAA-MM'). */
export function moverMes(periodo, n) {
    const [a, m] = periodo.split('-').map(Number);
    const total = a * 12 + (m - 1) + n;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** Los `cuantos` meses hasta `actual`, del más reciente al más antiguo. */
export const mesesHasta = (actual, cuantos = 24) => Array.from({ length: cuantos }, (_, i) => moverMes(actual, -i));

const CAMPOS_TOTALES = ['dias_trabajados', 'dias_puntuales', 'ausencias', 'dias_novedad', 'dias_descanso', 'dias_libre', 'dias_tarde',
    'minutos_trabajados', 'minutos_extra', 'minutos_bano', 'minutos_break', 'minutos_almuerzo', 'minutos_capacitacion'];

/**
 * Los mismos totales que arma el servidor (domain/asistencia/resumenMensual.js), pero sobre las personas filtradas,
 * para que los KPIs respondan a los filtros. Sin días trabajados la puntualidad es null ("—"), nunca 0 ni 100.
 */
export function totalesDeEmpleados(empleados) {
    const t = Object.fromEntries(CAMPOS_TOTALES.map((c) => [c, empleados.reduce((a, e) => a + (Number(e[c]) || 0), 0)]));
    t.empleados = empleados.length;
    t.porcentaje_puntualidad = t.dias_trabajados > 0 ? Math.round((t.dias_puntuales / t.dias_trabajados) * 100) : null;
    return t;
}

// ---------- Estadísticas por centro de costo (§106.1): una sola agregación para la tabla y las gráficas ----------

const SIN_CENTRO = 'Sin centro de costo';

/**
 * Por centro de costo: personas, estadística del mes hasta hoy y de cada semana (lunes a domingo, completa aunque
 * cruce de mes, hasta hoy). Tabla, composición y mapa de calor salen de aquí, así sus cifras siempre coinciden.
 * Ordenado por nombre, sin agrupar en "Otros".
 */
export function agregarPorCentro(empleados, semanas, hoy) {
    const mapa = new Map();
    for (const e of empleados) {
        const centro = e.centro_costo || SIN_CENTRO;
        if (!mapa.has(centro)) mapa.set(centro, []);
        mapa.get(centro).push(e);
    }
    return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([centro, lista]) => ({
        centro,
        personas: lista.length,
        mes: sumarEstadisticas(lista.map((e) => estadisticaDias(e.dias || [], hoy))),
        semanas: Object.fromEntries(semanas.map((s) => [s.lunes, sumarEstadisticas(lista.map((e) => estadisticaDias(diasDeSemana(e, s), hoy)))]))
    }));
}

/** Segmentos de la composición de los días, siempre en este orden. "Descanso y libre" van juntos. */
export const SEGMENTOS_COMPOSICION = [
    { id: 'puntual', label: 'Puntual', estilo: 'puntual', de: (est) => est.puntual },
    { id: 'tarde', label: 'Tarde', estilo: 'tarde', de: (est) => est.tarde },
    { id: 'ausente', label: 'Ausente', estilo: 'ausente', de: (est) => est.ausente },
    { id: 'novedad', label: 'Novedad RRHH', estilo: 'novedad', de: (est) => est.novedad },
    { id: 'descanso', label: 'Descanso y libre', estilo: 'descanso', de: (est) => est.descanso + est.libre },
    { id: 'pendiente', label: 'Sin cerrar', estilo: 'pendiente', de: (est) => est.pendiente }
];

/** Días con estado (sin "sin jornada" ni días futuros): la base de la composición y del ausentismo. */
export const diasConEstado = (est) => SEGMENTOS_COMPOSICION.reduce((a, s) => a + s.de(est), 0);

/** Porcentajes enteros que suman exactamente 100 (mayor residuo). Sin total, todos 0. */
export function porcentajesEnteros(valores) {
    const total = valores.reduce((a, v) => a + v, 0);
    if (total <= 0) return valores.map(() => 0);
    const exactos = valores.map((v) => (v / total) * 100);
    const enteros = exactos.map(Math.floor);
    let falta = 100 - enteros.reduce((a, v) => a + v, 0);
    const orden = exactos.map((v, i) => [v - Math.floor(v), i]).filter(([, i]) => valores[i] > 0).sort((a, b) => b[0] - a[0]);
    for (let k = 0; falta > 0 && orden.length; k = (k + 1) % orden.length, falta -= 1) enteros[orden[k][1]] += 1;
    return enteros;
}

/** Composición de una estadística: segmentos con días, % exacto y % entero (que suman 100). */
export function composicion(est) {
    const dias = SEGMENTOS_COMPOSICION.map((s) => s.de(est));
    const total = dias.reduce((a, v) => a + v, 0);
    const enteros = porcentajesEnteros(dias);
    return {
        total,
        segmentos: SEGMENTOS_COMPOSICION.map((s, i) => ({ ...s, dias: dias[i], exacto: total ? (dias[i] / total) * 100 : 0, entero: enteros[i] }))
            .filter((s) => s.dias > 0)
    };
}

/** Ausentismo (%) de una estadística: días ausentes / días con estado; null sin días con estado. */
export function ausentismo(est) {
    const total = diasConEstado(est);
    return total > 0 ? (est.ausente / total) * 100 : null;
}

/** Fondo del mapa de calor (kit final): rgba(214, 60, 50, 0,08 + valor × 0,57), con el ausentismo de 0 a 100 %. */
export function fondoCalor(porcentaje) {
    const v = Math.min(1, Math.max(0, (Number(porcentaje) || 0) / 100));
    return `rgba(214, 60, 50, ${Math.round((0.08 + v * 0.57) * 1000) / 1000})`;
}

/**
 * Resaltar en la grilla los días de un estado al pulsar su KPI (asistencia.md §140). `filtro` = id del KPI.
 * Hoy en turno cuenta como puntual o tarde según cómo llegó.
 */
export const RESALTADOS = {
    puntual: 'Puntual', trabajado: 'Días trabajados', ausente: 'Ausencias', novedad: 'Novedad RRHH',
    descanso: 'Descanso y libre', tarde: 'Llegó tarde', extra: 'Con horas extra'
};

export function coincideResaltado(dia, filtro) {
    if (!dia || !filtro || dia.estado === 'programado') return false;
    const v = estadoBase(dia);
    const puntual = v.estilo === 'puntual' || (v.estilo === 'turno' && !v.tarde);
    const tarde = v.estilo === 'tarde' || (v.estilo === 'turno' && v.tarde);
    switch (filtro) {
        case 'puntual': return puntual;
        case 'tarde': return tarde;
        case 'trabajado': return puntual || tarde;
        case 'ausente': return v.estilo === 'ausente';
        case 'novedad': return v.estilo === 'novedad';
        case 'descanso': return v.estilo === 'descanso' || v.estilo === 'libre';
        case 'extra': return Number(dia.minutos_extra) > 0;
        default: return false;
    }
}
