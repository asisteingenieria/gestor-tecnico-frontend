// Vista de horas extra (backend asistencia.md §170): rótulos, estados y formatos. Los % de pago NO van aquí: llegan del
// servidor (cambian con la ley por fechas) y se muestran en el tooltip y la leyenda.
import { Clock, CalendarClock, Check, CircleDashed, X, Ban, MinusCircle, Sun, Moon } from 'lucide-react';

// Las 5 clases y la extra nocturna dominical o festiva (HEN-F, §173), en este orden y con estos colores (horas-extra.css, .hx-c-<clase>).
export const CLASES = [
    { clase: 'recargo_nocturno', corto: 'RN', nombre: 'Recargo nocturno' },
    { clase: 'extras_diurnas', corto: 'HED', nombre: 'Extra diurna' },
    { clase: 'extras_nocturnas', corto: 'HEN', nombre: 'Extra nocturna' },
    { clase: 'dominicales_festivas', corto: 'D-F', nombre: 'Dominical / festivo' },
    { clase: 'extras_dominicales_festivas', corto: 'HED-F', nombre: 'Extra dominical / festiva' },
    { clase: 'extras_nocturnas_dominicales_festivas', corto: 'HEN-F', nombre: 'Extra nocturna dominical / festiva' }
];
export const CLASE = Object.fromEntries(CLASES.map((c) => [c.clase, c]));

export const ESTADOS_HE = ['pendiente', 'por_cumplir', 'cumplida', 'parcial', 'no_cumplida', 'rechazada', 'cancelada'];
export const ESTADOS_DOM = ['domingo_cumplido', 'domingo_no_cumplido'];
// Recargo nocturno del turno ordinario (§173): el día con noche trabajada dentro del turno de la malla.
export const ESTADOS_TURNO = ['turno_nocturno'];
export const ESTADO = {
    pendiente: { label: 'Pendiente', icono: Clock },
    por_cumplir: { label: 'Por cumplir', icono: CalendarClock },
    cumplida: { label: 'Cumplida', icono: Check },
    parcial: { label: 'Parcial', icono: CircleDashed },
    no_cumplida: { label: 'No cumplida', icono: X },
    rechazada: { label: 'Rechazada', icono: Ban },
    cancelada: { label: 'Cancelada', icono: MinusCircle },
    domingo_cumplido: { label: 'Domingo cumplido', icono: Sun },
    domingo_no_cumplido: { label: 'Domingo no cumplido', icono: Sun },
    turno_nocturno: { label: 'Recargo nocturno', icono: Moon }
};

// Tipo de la fila (filtro "Tipo" de la vista y del panel).
export const TIPOS_HX = [['solicitadas', 'Solicitadas'], ['malla', 'Malla dom./fest.'], ['turno', 'Turno nocturno'], ['todas', 'Todas']];
export const esDelTipo = (l, tipo) => !tipo || tipo === 'todas' || (tipo === 'solicitadas' ? l.tipo === 'solicitada' : l.tipo === tipo);

/** Lunes ('YYYY-MM-DD') de la semana de una fecha. */
export function lunesDe(fecha) {
    const d = new Date(`${String(fecha).slice(0, 10)}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
}

export const AGRUPAR = [
    { id: 'campania', label: 'Campaña' },
    { id: 'centro', label: 'Centro de costo' },
    { id: 'cargo', label: 'Cargo' },
    { id: 'jefe', label: 'Jefe' },
    { id: 'empleado', label: 'Empleado' },
    { id: 'dia', label: 'Día' }
];

// Formatos colombianos: miles con punto, decimal con coma.
export const fmtNum = (n, dec = 2) => (Number(n) || 0).toLocaleString('es-CO', { maximumFractionDigits: dec });
export const fmtH = (n) => `${fmtNum(n)} h`;
export const fmtPesos = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString('es-CO')}`;
export const fmtPct = (n) => (n == null ? '—' : `${fmtNum(n, 1)} %`);

export function fmtMin(min) {
    const m = Math.round(Number(min) || 0);
    if (m === 0) return '0 h';
    const h = Math.floor(m / 60);
    const r = m % 60;
    return h && r ? `${h} h ${r} min` : h ? `${h} h` : `${r} min`;
}

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function fmtDia(fecha) {
    if (!fecha) return '';
    const [a, m, d] = String(fecha).slice(0, 10).split('-').map(Number);
    return `${DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]} ${String(d).padStart(2, '0')} ${MESES[m - 1]}`;
}

/** Fecha y hora de un instante del servidor, en hora de Colombia. */
export function fmtInstante(v) {
    if (!v) return '';
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v);
    return d.toLocaleString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
}

// De dónde salió el último registro del día (§171).
const ORIGEN = { molinete: 'molinete', asislock: 'AsisLock', empleado: 'portal', intranet: 'intranet', director: 'ajuste del jefe', sistema: 'sistema' };
export const textoOrigen = (o) => (o ? ORIGEN[o] || o : null);

/**
 * Cumplimiento de una hora extra solicitada (§171): lo que estuvo de lo aprobado y, si no es lo mismo, lo que se paga.
 * La hora a medias se paga entera desde el mínimo del parámetro (35 min); con menos, esa hora no se paga.
 */
export function textoCumplimientoHx(l) {
    if (l.estado === 'pendiente') return 'Por aprobar';
    if (l.estado === 'por_cumplir') return 'Aún no ocurre';
    if (['rechazada', 'cancelada'].includes(l.estado)) return '—';
    const presente = l.minutos_presente ?? l.minutos_cumplidos ?? 0;
    const pagados = l.minutos_pagados ?? (l.estado === 'no_cumplida' ? 0 : presente);
    const base = `${fmtMin(presente)} de ${fmtMin(l.minutos_aprobados)}`;
    if (l.estado === 'no_cumplida') return presente > 0 ? `${base} · no alcanza el mínimo, no se paga` : `${base} · no se paga`;
    if (pagados !== presente) return `${base} · se paga ${fmtMin(pagados)}`;
    return `${base} cumplidas`;
}

export function nombrePeriodo(periodo) {
    if (!periodo) return '';
    const [a, m] = periodo.split('-').map(Number);
    const t = new Date(Date.UTC(a, m - 1, 1)).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return t.charAt(0).toUpperCase() + t.slice(1);
}

export const periodoActual = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }).slice(0, 7);

export function iniciales(nombre = '') {
    const p = String(nombre).trim().split(/\s+/).filter(Boolean);
    return ((p[0]?.[0] || '') + (p.length > 2 ? p[2][0] : p[1]?.[0] || '')).toUpperCase() || '?';
}

// Chip de campaña: el color va por nombre de la campaña (tokens --cat-*), no por posición.
export function claseCampania(nombre = '') {
    const n = String(nombre).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    if (n.includes('HOGAR')) return 'hx-camp--hogar';
    if (n.includes('T&T') || n.includes('TYT')) return 'hx-camp--tyt';
    if (n.includes('MOVIL')) return 'hx-camp--movil';
    if (n.includes('OPERACION')) return 'hx-camp--operacion';
    if (n.includes('TECNOLOGIA')) return 'hx-camp--tecnologia';
    return '';
}

/** Texto del % vigente de una clase, con lo que trae el servidor. */
export function textoTarifa(clase, tarifa) {
    if (!tarifa?.pct) return null;
    const p = tarifa.pct;
    if (clase === 'dominicales_festivas' && p.dominicales_festivas !== p.dominicales_domingo) {
        return `Festivo trabajado: ${fmtNum(p.dominicales_festivas, 1)} % del valor hora. Domingo de la malla con descanso en la semana: ${fmtNum(p.dominicales_domingo, 1)} %.`;
    }
    return `Se paga al ${fmtNum(p[clase], 1)} % del valor hora.`;
}

/**
 * Recargo de la clase sobre la hora ordinaria (§170.1), para la columna Recargo: { texto, paga }.
 * Dominical/festivo tiene dos casos: el festivo trabajado (se paga con la hora) y el domingo de la malla (solo el recargo).
 */
export function recargoDe(clase, tarifa) {
    const r = tarifa?.recargo;
    const p = tarifa?.pct;
    if (!r || !p || r[clase] == null) return null;
    if (clase === 'dominicales_festivas' && p.dominicales_festivas !== p.dominicales_domingo) {
        return {
            texto: `${fmtNum(r.dominicales_festivas, 1)} %`,
            paga: `festivo ${fmtNum(p.dominicales_festivas, 1)} % · domingo ${fmtNum(p.dominicales_domingo, 1)} %`
        };
    }
    return { texto: `${fmtNum(r[clase], 1)} %`, paga: `se paga al ${fmtNum(p[clase], 1)} %` };
}

/** Error de axios en { mensaje, ref } para mostrar. */
export function errorDe(err) {
    const r = err?.response;
    return {
        mensaje: r?.data?.message || (r ? 'El servidor respondió con un error.' : 'No hay conexión con el servidor.'),
        ref: r ? `HTTP ${r.status} · ${new Date().toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour12: false })}` : null
    };
}
