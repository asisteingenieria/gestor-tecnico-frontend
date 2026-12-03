import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { nombreMes, moverMes, mesesHasta } from '../../utils/historicoVisual';

const horas = (min) => `${((Number(min) || 0) / 60).toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`;
const n = (v) => (Number(v) || 0).toLocaleString('es-CO');

/**
 * KPIs del histórico en una sola franja con divisores (asistencia.md §106): solo Ausencias, Tarde y Novedad llevan
 * color en la cifra. `t` = totales con los nombres del servidor (resumenMensual): porcentaje_puntualidad,
 * dias_puntuales, dias_trabajados, ausencias, dias_tarde, dias_novedad, dias_descanso, minutos_trabajados, minutos_extra.
 */
export const KpisHistorico = ({ t, enCurso, extra }) => (
    <div className="hist-kpis" role="group" aria-label="Totales del mes">
        <Kpi label="Puntualidad" valor={t.porcentaje_puntualidad != null ? `${t.porcentaje_puntualidad} %` : '—'}
            sub={t.dias_trabajados > 0 ? `${n(t.dias_puntuales)} de ${n(t.dias_trabajados)}` : 'sin días trabajados'}
            title="Días puntuales / días trabajados" />
        <Kpi label="Días trabajados" valor={n(t.dias_trabajados)} sub={enCurso ? 'hasta hoy' : 'mes cerrado'} />
        <Kpi label="Ausencias" valor={n(t.ausencias)} color={t.ausencias > 0 ? 'ausente' : null} sub={extra?.ausencias} />
        <Kpi label="Días tarde" valor={n(t.dias_tarde)} color={t.dias_tarde > 0 ? 'tarde' : null} sub={extra?.tarde} />
        <Kpi label="Días con novedad" valor={n(t.dias_novedad)} color={t.dias_novedad > 0 ? 'novedad' : null} sub="RRHH" />
        <Kpi label="Descanso / libre" valor={n(t.dias_descanso)} sub={t.dias_libre ? `${n(t.dias_libre)} libre${t.dias_libre === 1 ? "" : "s"} aprobado${t.dias_libre === 1 ? "" : "s"}` : "de la malla"} />
        <Kpi label="Horas trabajadas" valor={horas(t.minutos_trabajados)} sub={`${horas(t.minutos_extra)} extra`} />
    </div>
);

const Kpi = ({ label, valor, sub, color, title }) => (
    <div className="hist-kpi" title={title}>
        <div className="hist-kpi-label">{label}</div>
        <div className={`hist-kpi-valor${color ? ` hist-kpi-valor--${color}` : ''}`}>{valor}</div>
        {sub && <div className="hist-kpi-sub">{sub}</div>}
    </div>
);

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
