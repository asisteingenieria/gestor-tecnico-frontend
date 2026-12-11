import React, { useState } from 'react';
import { CUMPLIMIENTO, formatearHoras, formatearMinutos, diaMes, textoCumplimiento } from '../../utils/reporteHorasExtra';

// Celda "Cumplimiento" del reporte de horas extras (asistencia.md §113): cuánto de lo aprobado cumplió la persona y,
// por cada hora extra, si se quedó, hasta qué hora (último registro del día) o si todavía está programada. Lo usan el
// reporte del jefe y el de financiera/Workforce.
// Desde §125 también cada domingo de la malla: turno, llegada, último registro, lo trabajado y si cumplió, con lo que
// se paga al 90 % y al 115 %.

const VISIBLES = 3;

// Domingo de la malla o festivo trabajado de lunes a sábado (§130): "Dom 27/12" / "Festivo 25/12".
const diaCorto = (d) => `${d.tipo === 'festivo' ? 'Festivo' : 'Dom'} ${diaMes(d.fecha)}`;

const hm = (hora) => (hora ? String(hora).slice(0, 5) : null);

// "Llegó 08:57 · último registro 15:34 · trabajó 6 h de 6 h · 6 h al 90 %".
function textoDomingo(d) {
    const partes = [];
    if (d.entrada) partes.push(`llegó ${hm(d.entrada)}`);
    if (d.ultimo_registro) partes.push(`último registro ${hm(d.ultimo_registro)}`);
    // §127: si ese día tenía novedad de RRHH, se dice por qué no cumplió.
    if (d.novedad) partes.push(`con novedad: ${d.novedad}`);
    else if (d.estado === 'no_cumplio' && !d.entrada) partes.push('sin registros ese día');
    partes.push(`trabajó ${formatearMinutos(d.minutos_trabajados)} de ${formatearMinutos(d.minutos_programados)}`);
    if (d.minutos_dominical > 0) partes.push(`${formatearMinutos(d.minutos_dominical)} al 90 %`);
    if (d.minutos_extra_dominical > 0) partes.push(`${formatearMinutos(d.minutos_extra_dominical)} al 115 %`);
    if (d.estado === 'abierta') partes.push('no se paga hasta cerrar la jornada');
    return partes.join(' · ');
}

const Etiqueta = ({ estado }) => {
    const e = CUMPLIMIENTO[estado] || CUMPLIMIENTO.sin_franja;
    return <span className={`ai-badge ${e.badge}`} style={{ height: 20, padding: '0 8px', fontSize: 11 }}>{e.label}</span>;
};

const CumplimientoHorasExtra = ({ cumplimiento }) => {
    const [abierto, setAbierto] = useState(false);
    const horas = cumplimiento?.horas_extra ?? [];
    const domingos = cumplimiento?.domingos ?? [];
    if (horas.length === 0 && domingos.length === 0) return <span className="ai-muted" style={{ fontSize: 12 }}>—</span>;
    const items = [
        ...horas.map((h) => ({ tipo: 'hora', h })),
        ...domingos.map((d) => ({ tipo: 'domingo', d }))
    ];
    const lista = abierto ? items : items.slice(0, VISIBLES);
    const pagadosDomingo = domingos.reduce((acc, d) => acc + (d.minutos_pagados || 0), 0);

    return (
        <div style={{ display: 'grid', gap: 4, minWidth: 260 }}>
            {horas.length > 0 && (
                <span style={{ fontSize: 12, fontWeight: 600 }}>
                    {formatearHoras(cumplimiento.cumplidas_horas)} h cumplidas de {formatearHoras(cumplimiento.aprobadas_horas)} h aprobadas
                    {/* Solo en el de financiera, que ve todas las aprobadas (§113.1); el del jefe trae solo lo cumplido. */}
                    {cumplimiento.programadas_horas > 0 && (
                        <span className="ai-muted" style={{ fontWeight: 400 }}> · {formatearHoras(cumplimiento.programadas_horas)} h por cumplir</span>
                    )}
                </span>
            )}
            {domingos.length > 0 && (
                <span style={{ fontSize: 12, fontWeight: 600 }}>
                    {domingos.length} {domingos.length === 1 ? 'domingo o festivo' : 'domingos y festivos'} de la malla ·{formatearMinutos(pagadosDomingo)} pagados
                </span>
            )}
            {lista.map((item) => {
                if (item.tipo === 'hora') {
                    const h = item.h;
                    const franja = h.hora_inicio && h.hora_fin ? `${h.hora_inicio}–${h.hora_fin}` : 'sin franja';
                    return (
                        <span
                            key={`h${h.idhora_extra}`}
                            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, flexWrap: 'wrap' }}
                            title={[`Hora extra #${h.idhora_extra} del ${diaMes(h.fecha)}, ${franja}`, textoCumplimiento(h), h.motivo].filter(Boolean).join('\n')}
                        >
                            <Etiqueta estado={h.estado} />
                            <span>{diaMes(h.fecha)} {franja}</span>
                            <span className="ai-muted">{[h.novedad && `con novedad: ${h.novedad}`, ...textoCumplimiento(h).split(' · ').slice(1)].filter(Boolean).join(' · ')}</span>
                        </span>
                    );
                }
                const d = item.d;
                const turno = d.hora_entrada && d.hora_salida ? `${d.hora_entrada}–${d.hora_salida}` : '';
                return (
                    <span
                        key={`d${d.fecha}`}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, flexWrap: 'wrap' }}
                        title={[`${diaCorto(d)} de la malla, turno ${turno}`, textoDomingo(d), d.minutos_semana != null && `Semana: ${formatearMinutos(d.minutos_semana)} ordinarias`].filter(Boolean).join('\n')}
                    >
                        <Etiqueta estado={d.estado} />
                        <span>{diaCorto(d)} {turno}</span>
                        <span className="ai-muted">{textoDomingo(d)}</span>
                    </span>
                );
            })}
            {items.length > VISIBLES && (
                <button
                    type="button" className="ai-link-btn" onClick={() => setAbierto((v) => !v)}
                    style={{ justifySelf: 'start', fontSize: 12, background: 'none', border: 0, padding: 0, color: 'var(--primary)', cursor: 'pointer' }}
                >
                    {abierto ? 'Ver menos' : `Ver las ${items.length}`}
                </button>
            )}
        </div>
    );
};

export default CumplimientoHorasExtra;
