import React, { useMemo, useState } from 'react';
import { Building2 } from 'lucide-react';
import { tardeExacto } from '../../utils/llegadaAsistencia';
import { semanasDelMes, CATEGORIAS_DIA, estadisticaDias, sumarEstadisticas, diasDeSemana } from '../../utils/historicoSemanas';

const SIN_CENTRO = 'Sin centro de costo';
const num = (v) => (Number(v) || 0).toLocaleString('es-CO', { maximumFractionDigits: 1 });
const Cero = ({ v, children }) => <span className={Number(v) ? undefined : 'hist-cero'}>{children ?? num(v)}</span>;

// Estadísticas por centro de costo del histórico (asistencia.md §105 y §106): del mes hasta hoy o de una semana (lunes
// a domingo, completa aunque cruce de mes). Un clic en un centro filtra la grilla (`onElegir`); un segundo clic o
// "Todos" quita el filtro. `activo` = el centro elegido. Recibe las personas ya filtradas por búsqueda y cargo.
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
            <td style={{ fontWeight: 700 }}>{est.puntualidad != null ? `${est.puntualidad} %` : <span className="hist-cero">—</span>}</td>
            <td><Cero v={est.dias_trabajados} /></td>
            {CATEGORIAS_DIA.map((c) => <td key={c.id}><Cero v={est[c.id]} /></td>)}
            <td><Cero v={est.minutos_tarde}>{est.minutos_tarde > 0 ? tardeExacto(est.segundos_tarde, est.minutos_tarde) : '0'}</Cero></td>
            <td><Cero v={est.minutos_trabajados}>{num(est.minutos_trabajados / 60)}</Cero></td>
            <td><Cero v={est.minutos_extra}>{num(est.minutos_extra / 60)}</Cero></td>
        </>
    );

    return (
        <section className="hist-panel" aria-label="Estadísticas por centro de costo">
            <div className="hist-panel-head">
                <h3 className="hist-panel-title"><Building2 size={17} strokeWidth={2} aria-hidden="true" /> Estadísticas por centro de costo</h3>
                <span style={{ fontSize: 12.5, color: 'var(--hist-text-muted)' }}>hasta hoy · clic en un centro para filtrar la grilla</span>
                <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                    {activo && <button type="button" className="hist-btn" onClick={() => onElegir('')}>Todos</button>}
                    <select className="hist-select" value={semanaId} onChange={(e) => setSemanaId(e.target.value)} aria-label="Periodo de las estadísticas">
                        <option value="">Todo el mes</option>
                        {semanas.map((s) => <option key={s.lunes} value={s.lunes} disabled={s.lunes > hoy}>Semana {s.numero} · {s.etiqueta}</option>)}
                    </select>
                </div>
            </div>
            <div style={{ overflowX: 'auto' }}>
                <table className="hist-stats">
                    <thead>
                        <tr>
                            <th>Centro de costo</th>
                            <th>Personas</th>
                            <th>Puntualidad</th>
                            <th>Días trab.</th>
                            {CATEGORIAS_DIA.map((c) => <th key={c.id}>{c.label}</th>)}
                            <th>Tiempo tarde</th>
                            <th>H. trabajadas</th>
                            <th>H. extra</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filas.map((f) => {
                            const elegido = activo === f.centro;
                            return (
                                <tr key={f.centro} className={`hist-clic${elegido ? ' hist-elegido' : ''}`} tabIndex={0} aria-pressed={elegido}
                                    onClick={() => onElegir(elegido ? '' : f.centro)}
                                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onElegir(elegido ? '' : f.centro); } }}
                                    title={elegido ? 'Clic para ver todos los centros' : 'Clic para ver solo este centro en la grilla'}>
                                    <td style={{ fontWeight: 600 }}>{f.centro}</td>
                                    <td>{f.personas}</td>
                                    {celdas(f.est)}
                                </tr>
                            );
                        })}
                    </tbody>
                    {filas.length > 1 && (
                        <tfoot>
                            <tr>
                                <td>Total</td>
                                <td>{filas.reduce((a, f) => a + f.personas, 0)}</td>
                                {celdas(total)}
                            </tr>
                        </tfoot>
                    )}
                </table>
            </div>
        </section>
    );
};

export default EstadisticasCentroCosto;
