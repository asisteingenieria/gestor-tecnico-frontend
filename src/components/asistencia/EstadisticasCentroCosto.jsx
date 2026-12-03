import React, { useMemo, useState } from 'react';
import { Building2 } from 'lucide-react';
import { tardeExacto } from '../../utils/llegadaAsistencia';
import { semanasDelMes, CATEGORIAS_DIA, estadisticaDias, sumarEstadisticas, diasDeSemana, horas } from '../../utils/historicoSemanas';

const SIN_CENTRO = 'Sin centro de costo';
const colorPuntualidad = (p) => (p == null ? 'var(--ink-subtle)' : p >= 90 ? '#16a34a' : p >= 75 ? '#d97706' : '#dc2626');

// Estadísticas por centro de costo del histórico (asistencia.md §105), en lugar de las gráficas y la tabla por
// empleado: del mes hasta hoy o de una semana (lunes a domingo, completa aunque cruce de mes). Un clic en un centro
// filtra la grilla (`onElegir`); `activo` = el centro elegido. Recibe las personas ya filtradas por búsqueda y cargo.
const EstadisticasCentroCosto = ({ empleados, periodo, hoy, activo, onElegir }) => {
    const semanas = useMemo(() => semanasDelMes(periodo), [periodo]);
    const [semanaId, setSemanaId] = useState('');
    const semana = semanas.find((s) => s.lunes === semanaId) || null;

    const filas = useMemo(() => {
        const mapa = new Map();
        for (const e of empleados) {
            const centro = e.centro_costo || SIN_CENTRO;
            if (!mapa.has(centro)) mapa.set(centro, []);
            mapa.get(centro).push(estadisticaDias(diasDeSemana(e, semana), hoy));
        }
        return [...mapa.entries()]
            .map(([centro, lista]) => ({ centro, personas: lista.length, est: sumarEstadisticas(lista) }))
            .sort((a, b) => a.centro.localeCompare(b.centro));
    }, [empleados, semana, hoy]);
    const total = useMemo(() => sumarEstadisticas(filas.map((f) => f.est)), [filas]);

    const celdas = (est) => (
        <>
            <td className="ai-num" style={{ fontWeight: 800, color: colorPuntualidad(est.puntualidad) }}>{est.puntualidad != null ? `${est.puntualidad}%` : '—'}</td>
            <td className="ai-num">{est.dias_trabajados}</td>
            {CATEGORIAS_DIA.map((c) => (
                <td key={c.id} className="ai-num" style={{ fontWeight: est[c.id] > 0 ? 700 : 400, color: est[c.id] > 0 ? c.color : 'var(--ink-subtle)' }}>{est[c.id]}</td>
            ))}
            <td className="ai-num">{est.minutos_tarde > 0 ? tardeExacto(est.segundos_tarde, est.minutos_tarde) : '—'}</td>
            <td className="ai-num">{horas(est.minutos_trabajados)}</td>
            <td className="ai-num">{horas(est.minutos_extra)}</td>
        </>
    );

    return (
        <div className="ai-panel">
            <div className="ai-panel-head" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <h3 className="ai-panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Building2 size={18} strokeWidth={2} aria-hidden="true" /> Estadísticas por centro de costo
                    <span className="ai-muted" style={{ fontWeight: 400, fontSize: 13 }}>· hasta hoy · clic en un centro para filtrar la grilla</span>
                </h3>
                <select className="ai-input ai-monitor-select" style={{ marginLeft: 'auto' }} value={semanaId} onChange={(e) => setSemanaId(e.target.value)} aria-label="Periodo de las estadísticas">
                    <option value="">Todo el mes</option>
                    {semanas.map((s) => <option key={s.lunes} value={s.lunes} disabled={s.lunes > hoy}>Semana {s.numero} · {s.etiqueta}</option>)}
                </select>
            </div>
            <div style={{ overflowX: 'auto' }}>
                <table className="ai-table ai-table--dense">
                    <thead>
                        <tr>
                            <th>Centro de costo</th>
                            <th className="ai-num">Personas</th>
                            <th className="ai-num">Puntualidad</th>
                            <th className="ai-num">Días trab.</th>
                            {CATEGORIAS_DIA.map((c) => <th key={c.id} className="ai-num">{c.label}</th>)}
                            <th className="ai-num">Tiempo tarde</th>
                            <th className="ai-num">H. trabajadas</th>
                            <th className="ai-num">H. extra</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filas.map((f) => {
                            const elegido = activo === f.centro;
                            return (
                                <tr key={f.centro} onClick={() => onElegir(elegido ? '' : f.centro)} title={elegido ? 'Clic para ver todos los centros' : 'Clic para ver solo este centro en la grilla'}
                                    style={{ cursor: 'pointer', background: elegido ? 'color-mix(in srgb, var(--primary) 10%, transparent)' : undefined }}>
                                    <td style={{ fontWeight: 700 }}>{f.centro}</td>
                                    <td className="ai-num">{f.personas}</td>
                                    {celdas(f.est)}
                                </tr>
                            );
                        })}
                    </tbody>
                    {filas.length > 1 && (
                        <tfoot>
                            <tr style={{ fontWeight: 700 }}>
                                <td>Total</td>
                                <td className="ai-num">{filas.reduce((a, f) => a + f.personas, 0)}</td>
                                {celdas(total)}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>
        </div>
    );
};

export default EstadisticasCentroCosto;
