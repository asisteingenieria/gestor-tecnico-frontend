import React from 'react';
import { ChevronLeft, ChevronRight, CheckCircle2, Users, Timer, CalendarX, ClipboardList, Moon, AlertTriangle, Clock } from 'lucide-react';
import { nombreMes, moverMes, mesesHasta } from '../../utils/historicoVisual';

const horas = (min) => `${((Number(min) || 0) / 60).toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`;
const n = (v) => (Number(v) || 0).toLocaleString('es-CO');
const plural = (v, uno, varios) => `${n(v)} ${Number(v) === 1 ? uno : varios}`;

/**
 * KPIs del histórico (asistencia.md §109, kit final): 8 mosaicos de color en una fila, con ícono, cifra, rótulo y
 * barrita; el detalle va en el tooltip. `t` = totales con los nombres del servidor (resumenMensual):
 * porcentaje_puntualidad, dias_puntuales, dias_trabajados, ausencias, dias_tarde, dias_novedad, dias_descanso,
 * dias_libre, minutos_trabajados, minutos_extra. `extra` = textos adicionales del tooltip (ausencias, tarde).
 */
export const KpisHistorico = ({ t, enCurso, extra, resaltar, onResaltar }) => {
    const corte = enCurso ? 'hasta hoy' : 'mes cerrado';
    // Con onResaltar, los KPIs de días son botones: resaltan esos días en la grilla; otro clic lo quita (§140).
    const r = (filtro) => (onResaltar ? { filtro, activo: resaltar === filtro, onClick: () => onResaltar(resaltar === filtro ? null : filtro) } : {});
    return (
        <div className={`hist-kpis${resaltar ? ' hist-kpis--filtrando' : ''}`} role="group" aria-label="Totales del mes">
            <Kpi tipo="puntualidad" {...r('puntual')} icono={CheckCircle2} label="Puntualidad" valor={t.porcentaje_puntualidad != null ? `${t.porcentaje_puntualidad} %` : '—'}
                title={`Días puntuales / días trabajados: ${t.dias_trabajados > 0 ? `${n(t.dias_puntuales)} de ${n(t.dias_trabajados)}` : 'sin días trabajados'} · ${corte}`} />
            <Kpi tipo="trabajados" {...r('trabajado')} icono={Users} label="Días trabajados" valor={n(t.dias_trabajados)} title={`Días trabajados del equipo, ${corte}`} />
            <Kpi tipo="horas" icono={Timer} label="Horas trabajadas" valor={horas(t.minutos_trabajados)} title={`Horas trabajadas, ${corte}`} />
            <Kpi tipo="ausencias" {...r('ausente')} icono={CalendarX} label="Ausencias" valor={n(t.ausencias)} title={['Días con turno sin ingreso', extra?.ausencias].filter(Boolean).join(' · ')} />
            <Kpi tipo="novedad" {...r('novedad')} icono={ClipboardList} label="Días con novedad" valor={n(t.dias_novedad)} title="Días con novedad de RRHH (incapacidad, vacaciones, licencia, suspensión); no son ausencia" />
            <Kpi tipo="descanso" {...r('descanso')} icono={Moon} label="Días de descanso" valor={n(t.dias_descanso)}
                title={`Descansos de la malla${t.dias_libre ? ` · ${plural(t.dias_libre, 'libre aprobado', 'libres aprobados')}` : ''}`} />
            <Kpi tipo="tarde" {...r('tarde')} icono={AlertTriangle} label="Días tarde" valor={n(t.dias_tarde)} title={['Días con llegada tarde (sin tolerancia)', extra?.tarde].filter(Boolean).join(' · ')} />
            <Kpi tipo="extra" {...r('extra')} icono={Clock} label="Horas extra" valor={horas(t.minutos_extra)} title="Horas extra trabajadas" />
        </div>
    );
};

const Kpi = ({ tipo, icono: Icono, label, valor, title, filtro, activo, onClick }) => {
    const contenido = (
        <>
            <Icono size={20} strokeWidth={2} aria-hidden="true" />
            <span className="hist-kpi-valor">{valor}</span>
            <span className="hist-kpi-label">{label}</span>
        </>
    );
    if (!filtro) {
        return <div className={`hist-kpi hist-kpi--${tipo}`} title={title} aria-label={`${label}: ${valor}${title ? `. ${title}` : ''}`}>{contenido}</div>;
    }
    const ayuda = activo ? 'clic para quitar el resaltado' : 'clic para resaltar esos días en el calendario';
    return (
        <button type="button" className={`hist-kpi hist-kpi--${tipo}${activo ? ' is-activo' : ''}`} onClick={onClick} aria-pressed={activo}
            title={`${title} · ${ayuda}`} aria-label={`${label}: ${valor}. ${ayuda}`}>
            {contenido}
        </button>
    );
};

/** Selector de mes en español ("‹ Noviembre 2026 ›"), sin depender del idioma del navegador. */
export const SelectorMes = ({ periodo, maximo, onChange }) => {
    const meses = mesesHasta(maximo, 36);
    const siguiente = moverMes(periodo, 1);
    return (
        <div className="hist-mes">
            <button type="button" onClick={() => onChange(moverMes(periodo, -1))} aria-label="Mes anterior" title="Mes anterior"
                disabled={periodo <= meses[meses.length - 1]}>
                <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <select value={periodo} onChange={(e) => onChange(e.target.value)} aria-label="Mes">
                {meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
            </select>
            <button type="button" onClick={() => onChange(siguiente)} aria-label="Mes siguiente" title="Mes siguiente" disabled={siguiente > maximo}>
                <ChevronRight size={16} aria-hidden="true" />
            </button>
        </div>
    );
};
