import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Doughnut } from 'react-chartjs-2';
import { Chart as ChartJS, ArcElement, Tooltip } from 'chart.js';
import { BarChart3, X } from 'lucide-react';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import { nombrePeriodo } from '../../utils/reporteHorasExtra';
import { CELDA, claseDia, tardeExacto } from '../../utils/llegadaAsistencia';
import { textoNovedadAprobada } from '../../utils/novedadesAsistencia';
import {
    semanasDelMes, CATEGORIAS_DIA, estadisticaDias, diasDeSemana, diasConSemanas, horas
} from '../../utils/historicoSemanas';

ChartJS.register(ArcElement, Tooltip);

const DIAS_SEMANA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

// Estadística de una persona en el histórico (asistencia.md §105): torta del mes hasta hoy y, semana por semana
// (lunes a domingo, completa aunque cruce de mes), sus días y conteos. Se abre con un clic en su nombre, en el
// histórico de jefes, directores y coordinadores y en el de financiera y Workforce. `hrefDia(fecha)` = su trazabilidad.
const EstadisticaEmpleadoModal = ({ empleado, periodo, hoy, hrefDia, onClose }) => {
    useEffect(() => {
        // En captura: cierra solo esta ventana, no la de la campaña que pueda haber debajo (financiera).
        const conEscape = (e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            onClose();
        };
        window.addEventListener('keydown', conEscape, true);
        return () => window.removeEventListener('keydown', conEscape, true);
    }, [onClose]);

    const semanas = useMemo(() => semanasDelMes(periodo), [periodo]);
    const mes = useMemo(() => estadisticaDias(empleado.dias || [], hoy), [empleado, hoy]);
    const porSemana = useMemo(() => semanas.map((s) => ({ semana: s, est: estadisticaDias(diasDeSemana(empleado, s), hoy) })), [semanas, empleado, hoy]);
    const diaDe = useMemo(() => Object.fromEntries(diasConSemanas(empleado).map((d) => [d.fecha, d])), [empleado]);

    const conDatos = CATEGORIAS_DIA.filter((c) => mes[c.id] > 0);
    const totalDias = conDatos.reduce((a, c) => a + mes[c.id], 0);
    const datosTorta = {
        labels: conDatos.map((c) => c.label),
        datasets: [{ data: conDatos.map((c) => mes[c.id]), backgroundColor: conDatos.map((c) => c.color), borderWidth: 2, borderColor: '#fff' }]
    };

    return createPortal(
        <div className="ai-overlay ai-scope" style={{ zIndex: 60 }} onClick={onClose}>
            <div className="ai-modal" style={{ maxWidth: 1100 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Estadística de ${nombrePropio(empleado.nombre)}`}>
                <div className="ai-modal-head">
                    <span className="ai-modal-icon"><BarChart3 size={20} strokeWidth={1.75} /></span>
                    <div>
                        <h2 className="ai-modal-title">{nombrePropio(empleado.nombre)}</h2>
                        <p className="ai-modal-sub">
                            {[empleado.documento && `CC ${empleado.documento}`, empleado.cargo && primeraMayuscula(empleado.cargo), empleado.centro_costo].filter(Boolean).join(' · ')}
                            {' · '}{nombrePeriodo(periodo)}, hasta hoy
                        </p>
                    </div>
                    <button type="button" className="ai-icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                </div>

                <div className="ai-modal-body" style={{ maxHeight: '78vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
                    {/* El mes: torta de cómo fue cada día y los números que la acompañan. */}
                    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
                        <div style={{ width: 220, height: 220, position: 'relative' }}>
                            {totalDias > 0 ? (
                                <>
                                    <Doughnut data={datosTorta} options={{ cutout: '62%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.raw} día${ctx.raw === 1 ? '' : 's'}` } } }, maintainAspectRatio: false }} />
                                    <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none', textAlign: 'center' }}>
                                        <div>
                                            <div style={{ fontSize: 26, fontWeight: 800 }}>{mes.puntualidad != null ? `${mes.puntualidad}%` : '—'}</div>
                                            <div className="ai-muted" style={{ fontSize: 12 }}>puntualidad</div>
                                        </div>
                                    </div>
                                </>
                            ) : (
                                <div className="ai-muted" style={{ height: '100%', display: 'grid', placeItems: 'center', textAlign: 'center' }}>Sin días registrados en el mes</div>
                            )}
                        </div>
                        <div style={{ flex: 1, minWidth: 280, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                            {CATEGORIAS_DIA.map((c) => (
                                <div key={c.id} className="ai-panel" style={{ padding: '10px 12px', opacity: mes[c.id] > 0 ? 1 : 0.55 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }} className="ai-muted">
                                        <i aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: c.color, display: 'inline-block' }} />{c.label}
                                    </div>
                                    <div style={{ fontSize: 20, fontWeight: 800 }}>
                                        {mes[c.id]}
                                        {totalDias > 0 && mes[c.id] > 0 && <span className="ai-muted" style={{ fontSize: 12, fontWeight: 500 }}> · {Math.round((mes[c.id] / totalDias) * 100)}%</span>}
                                    </div>
                                </div>
                            ))}
                            <div className="ai-panel" style={{ padding: '10px 12px' }}>
                                <div className="ai-muted" style={{ fontSize: 12 }}>Tiempo tarde</div>
                                <div style={{ fontSize: 20, fontWeight: 800 }}>{mes.minutos_tarde > 0 ? tardeExacto(mes.segundos_tarde, mes.minutos_tarde) : '0'}</div>
                            </div>
                            <div className="ai-panel" style={{ padding: '10px 12px' }}>
                                <div className="ai-muted" style={{ fontSize: 12 }}>Horas trabajadas · extra</div>
                                <div style={{ fontSize: 20, fontWeight: 800 }}>{horas(mes.minutos_trabajados)} <span className="ai-muted" style={{ fontSize: 13, fontWeight: 600 }}>· {horas(mes.minutos_extra)}</span></div>
                            </div>
                        </div>
                    </div>

                    {/* Semana por semana, de lunes a domingo; la que cruza de mes va completa. */}
                    <div style={{ overflowX: 'auto' }}>
                        <table className="ai-table ai-table--dense">
                            <thead>
                                <tr>
                                    <th>Semana</th>
                                    <th>Días</th>
                                    {CATEGORIAS_DIA.map((c) => <th key={c.id} className="ai-num" title={c.label}>{c.label}</th>)}
                                    <th className="ai-num">Puntualidad</th>
                                    <th className="ai-num">Tiempo tarde</th>
                                    <th className="ai-num">H. trabajadas</th>
                                    <th className="ai-num">H. extra</th>
                                    <th className="ai-num" title="Días con un cambio de turno aprobado (ya trabajados) · los que vienen">Cambios de turno</th>
                                </tr>
                            </thead>
                            <tbody>
                                {porSemana.map(({ semana, est }) => {
                                    const futura = semana.lunes > hoy;
                                    return (
                                        <tr key={semana.lunes} style={futura ? { opacity: 0.6 } : undefined}>
                                            <td style={{ whiteSpace: 'nowrap' }}>
                                                <div style={{ fontWeight: 700 }}>Semana {semana.numero}</div>
                                                <div className="ai-muted" style={{ fontSize: 12 }}>{semana.etiqueta}</div>
                                            </td>
                                            <td>
                                                <div style={{ display: 'flex', gap: 3 }}>
                                                    {semana.fechas.map((f, i) => {
                                                        const d = diaDe[f];
                                                        const clase = d ? claseDia(d) : null;
                                                        const cfg = clase ? CELDA[clase] : null;
                                                        const titulo = `${f} · ${cfg ? cfg.label : 'sin jornada'}${d?.novedad_asistencia ? ` · ${textoNovedadAprobada(d.novedad_asistencia)}` : ''}`;
                                                        const fuera = !semana.enMes.includes(f);
                                                        return (
                                                            <Link key={f} to={hrefDia(f)} title={titulo} aria-label={titulo}
                                                                style={{ textDecoration: 'none', textAlign: 'center', opacity: fuera ? 0.75 : 1 }}>
                                                                <div className="ai-muted" style={{ fontSize: 9, lineHeight: 1.2 }}>{DIAS_SEMANA[i]}</div>
                                                                <div style={{
                                                                    width: 16, height: 16, borderRadius: 3, background: cfg ? cfg.bg : 'transparent',
                                                                    border: cfg ? 'none' : '1px dashed var(--border)', outline: f === hoy ? '1.5px solid var(--primary)' : 'none'
                                                                }} />
                                                            </Link>
                                                        );
                                                    })}
                                                </div>
                                            </td>
                                            {CATEGORIAS_DIA.map((c) => (
                                                <td key={c.id} className="ai-num" style={{ fontWeight: est[c.id] > 0 ? 700 : 400, color: est[c.id] > 0 ? c.color : 'var(--ink-subtle)' }}>{est[c.id]}</td>
                                            ))}
                                            <td className="ai-num">{est.puntualidad != null ? `${est.puntualidad}%` : '—'}</td>
                                            <td className="ai-num">{est.minutos_tarde > 0 ? tardeExacto(est.segundos_tarde, est.minutos_tarde) : '—'}</td>
                                            <td className="ai-num">{horas(est.minutos_trabajados)}</td>
                                            <td className="ai-num">{horas(est.minutos_extra)}</td>
                                            <td className="ai-num">{est.cambios_turno}{est.programados > 0 ? ` · ${est.programados} programado${est.programados === 1 ? '' : 's'}` : ''}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        <p className="ai-muted" style={{ fontSize: 12, margin: '8px 2px 0' }}>
                            Cada semana va de lunes a domingo, completa aunque empiece o termine en otro mes. Cuenta hasta hoy; clic en un día para ver su trazabilidad.
                        </p>
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default EstadisticaEmpleadoModal;
