import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Layers, BarChart3, Info, ChevronDown, ChevronRight } from 'lucide-react';
import { CLASES, CLASE, fmtNum, fmtPesos, fmtDia } from './formatoHx';
import { Tip, ErrorBloque, Esqueleto } from './piezasHx';
import { textoTarifa, recargoDe } from './formatoHx';

// Gráficos de la vista de horas extra (§170). Los datos llegan ya sumados del servidor: aquí no se suman filas.

const HorasPorClase = ({ porClase, conDinero, tarifa }) => {
    const total = porClase.reduce((a, c) => a + c.horas, 0);
    return (
        <div className="hx-card">
            <div className="hx-panel-head"><h3><Layers size={17} strokeWidth={2} aria-hidden="true" /> Horas por clase</h3>
                <span className="hx-panel-head-extra">{conDinero ? 'Horas y costo' : 'Horas'} · todo el filtro</span></div>
            {total === 0 ? <p className="hx-muted" style={{ padding: 16, fontSize: 13 }}>Sin horas cumplidas con estos filtros.</p> : (
                <div className="hx-barra100" role="img" aria-label={porClase.map((c) => `${CLASE[c.clase].corto} ${fmtNum(c.pct, 1)} %`).join(', ')}>
                    {porClase.filter((c) => c.horas > 0).map((c) => (
                        <div key={c.clase} className={`hx-c-${c.clase}`} style={{ flexGrow: c.horas, flexBasis: 0 }}>{c.pct >= 8 ? CLASE[c.clase].corto : ''}</div>
                    ))}
                </div>
            )}
            <table className="hx-leyenda">
                <thead><tr><th colSpan={2}>Clase</th><th className="hx-num" title="Recargo sobre la hora ordinaria, según la tarifa vigente">Recargo</th><th className="hx-num">Horas</th><th className="hx-num" title="Parte de las horas del filtro">% horas</th>{conDinero && <th className="hx-num">Costo</th>}</tr></thead>
                <tbody>
                    {porClase.map((c) => (
                        <tr key={c.clase} className={`hx-c-${c.clase} ${c.horas ? '' : 'is-cero'}`}>
                            <td style={{ width: 16 }}><i className="hx-punto" aria-hidden="true" /></td>
                            <td><Tip tabIndex={0} contenido={<><b>{CLASE[c.clase].nombre}</b>{textoTarifa(c.clase, tarifa)}</>}>
                                <b>{CLASE[c.clase].corto}</b> <span className="hx-muted">{CLASE[c.clase].nombre}</span></Tip></td>
                            <td className="hx-num hx-recargo">{(() => { const x = recargoDe(c.clase, tarifa); return x ? <><b>{x.texto}</b><small>{x.paga}</small></> : '—'; })()}</td>
                            <td className="hx-num"><b>{fmtNum(c.horas)} h</b></td>
                            <td className="hx-num hx-muted">{fmtNum(c.pct, 1)} %</td>
                            {conDinero && <td className="hx-num"><b>{fmtPesos(c.dinero)}</b></td>}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

const ALTO = 200;
const HorasPorDia = ({ dias, hoy, onDia, diaActivo }) => {
    const [tip, setTip] = useState(null);
    const max = Math.max(1, ...dias.map((d) => d.total));
    const escala = (() => { const paso = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((p) => max / p <= 4) || 2000; return { paso, tope: Math.ceil(max / paso) * paso }; })();
    const ancho = 1000;
    const izq = 36;
    const col = (ancho - izq) / dias.length;
    const y = (h) => 8 + (ALTO - 8) * (1 - h / escala.tope);
    const marcas = [];
    for (let v = 0; v <= escala.tope; v += escala.paso) marcas.push(v);
    const mostrar = (ev, d) => {
        const r = ev.currentTarget.getBoundingClientRect();
        setTip({ d, top: r.top - 8, left: r.left + r.width / 2 });
    };
    return (
        <div className="hx-card">
            <div className="hx-panel-head"><h3><BarChart3 size={17} strokeWidth={2} aria-hidden="true" /> Horas por día del mes</h3>
                <span className="hx-panel-head-extra">
                    {CLASES.map((c) => <span key={c.clase} className={`hx-c-${c.clase}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><i className="hx-punto" />{c.corto}</span>)}
                </span></div>
            <div className="hx-dias">
                <svg viewBox={`0 0 ${ancho} ${ALTO + 34}`} preserveAspectRatio="none" role="group" aria-label="Horas cumplidas por día">
                    {marcas.map((v) => (
                        <g key={v}>
                            <line x1={izq} x2={ancho} y1={y(v)} y2={y(v)} stroke="var(--hx-border)" strokeWidth="1" />
                            <text x={izq - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--hx-muted)">{fmtNum(v, 0)}</text>
                        </g>
                    ))}
                    {dias.map((d, i) => {
                        const x = izq + i * col;
                        const w = Math.max(3, col * 0.62);
                        let base = ALTO;
                        const dia = Number(d.fecha.slice(8));
                        return (
                            <g key={d.fecha} tabIndex={d.futuro ? -1 : 0} role="button" style={{ cursor: d.futuro ? 'default' : 'pointer', outline: 'none' }}
                                aria-label={`${fmtDia(d.fecha)}: ${fmtNum(d.total)} horas${d.festivo ? ', festivo' : d.domingo ? ', domingo' : ''}`}
                                aria-pressed={diaActivo === d.fecha}
                                onClick={() => !d.futuro && onDia(d.fecha)} onKeyDown={(ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && !d.futuro) { ev.preventDefault(); onDia(d.fecha); } }}
                                onMouseEnter={(ev) => mostrar(ev, d)} onMouseLeave={() => setTip(null)} onFocus={(ev) => mostrar(ev, d)} onBlur={() => setTip(null)}>
                                <rect x={x} y={0} width={col} height={ALTO} fill={d.hoy ? 'var(--hx-selected)' : diaActivo === d.fecha ? 'var(--hx-sub-band)' : 'transparent'} />
                                {CLASES.map((c) => {
                                    const h = d[c.clase] || 0;
                                    if (!h) return null;
                                    const alto = (ALTO - 8) * (h / escala.tope);
                                    base -= alto;
                                    return <rect key={c.clase} className={`hx-c-${c.clase}`} x={x + (col - w) / 2} y={base} width={w} height={Math.max(alto - 1, 1)} fill="var(--c)" rx="1.5" />;
                                })}
                                <text x={x + col / 2} y={ALTO + 14} textAnchor="middle" fontSize="11" fontWeight={d.hoy || d.domingo || d.festivo ? 800 : 500}
                                    fill={d.hoy ? 'var(--hx-primary)' : d.futuro ? 'var(--hx-muted)' : 'var(--hx-ink)'} opacity={d.futuro ? 0.6 : 1}>{dia}</text>
                                {(d.festivo || d.domingo) && <text x={x + col / 2} y={ALTO + 28} textAnchor="middle" fontSize="9.5" fill="var(--hx-muted)">{d.festivo ? 'fest' : 'dom'}</text>}
                            </g>
                        );
                    })}
                </svg>
            </div>
            <p className="hx-dias-nota"><Info size={14} strokeWidth={1.9} aria-hidden="true" />
                Los días después de hoy ({Number(hoy.slice(8))}) aún no suman. Clic en una barra: filtra la tabla por ese día.</p>
            {tip && createPortal(
                <div className="hx-dias-tip" style={{ top: tip.top, left: tip.left, transform: 'translate(-50%, -100%)' }}>
                    <b>{fmtDia(tip.d.fecha)}{tip.d.festivo ? ' · festivo' : tip.d.domingo ? ' · domingo' : ''}</b>
                    {CLASES.filter((c) => tip.d[c.clase]).map((c) => <div key={c.clase}>{c.corto}: {fmtNum(tip.d[c.clase])} h</div>)}
                    <div>Total: {fmtNum(tip.d.total)} h</div>
                </div>, document.body)}
            {/* Alternativa en tabla para lectores de pantalla. */}
            <table className="hx-sr">
                <caption>Horas por día</caption>
                <thead><tr><th>Día</th>{CLASES.map((c) => <th key={c.clase}>{c.corto}</th>)}<th>Total</th></tr></thead>
                <tbody>{dias.filter((d) => d.total > 0).map((d) => (
                    <tr key={d.fecha}><td>{fmtDia(d.fecha)}</td>{CLASES.map((c) => <td key={c.clase}>{fmtNum(d[c.clase])}</td>)}<td>{fmtNum(d.total)}</td></tr>
                ))}</tbody>
            </table>
        </div>
    );
};

/** Panel plegable "Distribución de horas": abierto por defecto en pantallas de 1800 px o más. */
const GraficosHx = ({ resumen, error, onReintentar, onDia, diaActivo }) => {
    const [abierto, setAbierto] = useState(() => window.innerWidth >= 1800);
    return (
        <section aria-label="Distribución de horas">
            {!abierto ? (
                <div className="hx-card">
                    <button type="button" className="hx-plegado" style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', color: 'var(--hx-ink)' }}
                        onClick={() => setAbierto(true)} aria-expanded="false">
                        <h3><ChevronRight size={17} strokeWidth={2} /> Distribución de horas</h3>
                        <span className="hx-muted" style={{ fontSize: 12 }}>Horas por clase y por día · Mostrar</span>
                    </button>
                </div>
            ) : (
                <>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 6 }}>
                        <button type="button" className="hx-btn hx-btn--enlace" onClick={() => setAbierto(false)} aria-expanded="true">
                            <ChevronDown size={15} strokeWidth={2} /> Ocultar gráficos</button>
                    </div>
                    {error ? <div className="hx-card"><ErrorBloque error={error} onReintentar={onReintentar} /></div>
                        : !resumen ? (
                            <div className="hx-graficos" aria-busy="true"><div className="hx-card hx-card-pad"><Esqueleto alto={220} /></div><div className="hx-card hx-card-pad"><Esqueleto alto={220} /></div></div>
                        ) : (
                            <div className="hx-graficos">
                                <HorasPorClase porClase={resumen.por_clase} conDinero={resumen.alcance.con_dinero} tarifa={resumen.tarifa} />
                                <HorasPorDia dias={resumen.por_dia} hoy={resumen.hoy} onDia={onDia} diaActivo={diaActivo} />
                            </div>
                        )}
                </>
            )}
        </section>
    );
};

export default GraficosHx;
