import React, { useState } from 'react';
import { CUMPLIMIENTO, formatearHoras, diaMes, textoCumplimiento } from '../../utils/reporteHorasExtra';

// Celda "Cumplimiento" del reporte de horas extras (asistencia.md §113): cuánto de lo aprobado cumplió la persona y,
// por cada hora extra, si se quedó, hasta qué hora (último registro del día) o si todavía está programada. Lo usan el
// reporte del jefe y el de financiera/Workforce.

const VISIBLES = 3;

const CumplimientoHorasExtra = ({ cumplimiento }) => {
    const [abierto, setAbierto] = useState(false);
    const horas = cumplimiento?.horas_extra ?? [];
    if (horas.length === 0) return <span className="ai-muted" style={{ fontSize: 12 }}>Solo domingos de la malla</span>;
    const lista = abierto ? horas : horas.slice(0, VISIBLES);

    return (
        <div style={{ display: 'grid', gap: 4, minWidth: 260 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>
                {formatearHoras(cumplimiento.cumplidas_horas)} h cumplidas de {formatearHoras(cumplimiento.aprobadas_horas)} h aprobadas
                {/* Solo en el de financiera, que ve todas las aprobadas (§113.1); el del jefe trae solo lo cumplido. */}
                {cumplimiento.programadas_horas > 0 && (
                    <span className="ai-muted" style={{ fontWeight: 400 }}> · {formatearHoras(cumplimiento.programadas_horas)} h por cumplir</span>
                )}
            </span>
            {lista.map((h) => {
                const estado = CUMPLIMIENTO[h.estado] || CUMPLIMIENTO.sin_franja;
                const franja = h.hora_inicio && h.hora_fin ? `${h.hora_inicio}–${h.hora_fin}` : 'sin franja';
                return (
                    <span
                        key={h.idhora_extra}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, flexWrap: 'wrap' }}
                        title={[`Hora extra #${h.idhora_extra} del ${diaMes(h.fecha)}, ${franja}`, textoCumplimiento(h), h.motivo].filter(Boolean).join('\n')}
                    >
                        <span className={`ai-badge ${estado.badge}`} style={{ height: 20, padding: '0 8px', fontSize: 11 }}>{estado.label}</span>
                        <span>{diaMes(h.fecha)} {franja}</span>
                        <span className="ai-muted">{textoCumplimiento(h).split(' · ').slice(1).join(' · ')}</span>
                    </span>
                );
            })}
            {horas.length > VISIBLES && (
                <button
                    type="button" className="ai-link-btn" onClick={() => setAbierto((v) => !v)}
                    style={{ justifySelf: 'start', fontSize: 12, background: 'none', border: 0, padding: 0, color: 'var(--primary)', cursor: 'pointer' }}
                >
                    {abierto ? 'Ver menos' : `Ver las ${horas.length}`}
                </button>
            )}
        </div>
    );
};

export default CumplimientoHorasExtra;
