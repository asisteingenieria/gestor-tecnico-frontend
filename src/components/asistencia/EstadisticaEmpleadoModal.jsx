import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { X, BarChart3, CalendarDays } from 'lucide-react';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import { nombrePeriodo } from '../../utils/reporteHorasExtra';
import { tardeExacto } from '../../utils/llegadaAsistencia';
import { textoNovedadAprobada } from '../../utils/novedadesAsistencia';
import { semanasDelMes, CATEGORIAS_DIA, estadisticaDias, diasDeSemana, diasConSemanas } from '../../utils/historicoSemanas';
import { estadoVisual, textoQueCabe, minimoEjePuntualidad } from '../../utils/historicoVisual';

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const COLOR = {
    puntual: 'var(--hist-c-puntual)', tarde: 'var(--hist-c-tarde)', ausente: 'var(--hist-c-ausente)', novedad: 'var(--hist-c-novedad)',
    descanso: 'var(--hist-c-descanso)', libre: 'var(--hist-c-libre)', pendiente: 'var(--hist-c-pendiente)'
};
const ETIQUETA = { puntual: 'Puntual', tarde: 'Tarde', ausente: 'Ausente', novedad: 'Novedad RRHH', descanso: 'Descanso', libre: 'Libre', pendiente: 'Sin cerrar' };
// Columnas fijas de la tabla semanal (px); los 7 días se reparten el resto. A 1366 px quedan unos 66 px por día.
const COLUMNAS = [
    ['Puntual', 54, 'puntual'], ['Tarde', 46, 'tarde'], ['Ausente', 56, 'ausente'], ['Novedad', 58, 'novedad'], ['Descanso', 64, 'descanso'],
    ['Libre', 42, 'libre'], ['Sin cerrar', 50, 'pendiente']
];
const ANCHO_SEMANA = 92;
const ANCHO_FIJO = ANCHO_SEMANA + COLUMNAS.reduce((a, c) => a + c[1], 0) + 80 + 84 + 56 + 54 + 62;

const num = (v) => (Number(v) || 0).toLocaleString('es-CO', { maximumFractionDigits: 1 });
const horasNum = (min) => num((Number(min) || 0) / 60);
const fechaCorta = (f) => `${Number(f.slice(8))} ${MESES[Number(f.slice(5, 7)) - 1]}`;
const rango = (s) => (s.lunes.slice(5, 7) === s.domingo.slice(5, 7)
    ? `${Number(s.lunes.slice(8))}–${fechaCorta(s.domingo)}`
    : `${fechaCorta(s.lunes)}–${fechaCorta(s.domingo)}`);
const Cero = ({ v, children }) => <span className={Number(v) ? undefined : 'hist-cero'}>{children ?? v}</span>;

// Ancho de un elemento, que se mantiene al día (dona, línea y tabla se adaptan sin scroll horizontal).
function useAncho(inicial) {
    const ref = useRef(null);
    const [ancho, setAncho] = useState(inicial);
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        const medir = () => setAncho(el.clientWidth);
        medir();
        const obs = new ResizeObserver(medir);
        obs.observe(el);
        return () => obs.disconnect();
    }, []);
    return [ref, ancho];
}

/** Dona en SVG: un arco por estado presente; al centro la puntualidad (puntuales / trabajados). */
const Dona = ({ conteos, puntualidad }) => {
    const total = conteos.reduce((a, c) => a + c.n, 0);
    const r = 56;
    const largo = 2 * Math.PI * r;
    let acumulado = 0;
    return (
        <svg width="148" height="148" viewBox="0 0 148 148" role="img"
            aria-label={`Puntualidad ${puntualidad != null ? `${puntualidad} %` : 'sin días trabajados'}. ${conteos.map((c) => `${ETIQUETA[c.id]}: ${c.n}`).join(', ')}`}>
            <title>{'El centro es la puntualidad: días puntuales / días trabajados. Los arcos reparten todos los días con estado del mes, hasta hoy.'}</title>
            <circle cx="74" cy="74" r={r} fill="none" stroke="var(--hist-soft)" strokeWidth="18" />
            {total > 0 && conteos.map((c) => {
                const tramo = (c.n / total) * largo;
                const arco = (
                    <circle key={c.id} cx="74" cy="74" r={r} fill="none" stroke={COLOR[c.id]} strokeWidth="18"
                        strokeDasharray={`${tramo} ${largo - tramo}`} strokeDashoffset={-acumulado} transform="rotate(-90 74 74)">
                        <title>{`${ETIQUETA[c.id]}: ${c.n} día${c.n === 1 ? '' : 's'} (${Math.round((c.n / total) * 100)} %)`}</title>
                    </circle>
                );
                acumulado += tramo;
                return arco;
            })}
            <text x="74" y="76" textAnchor="middle" style={{ fontSize: 26, fontWeight: 700, fill: 'var(--hist-text)' }}>{puntualidad != null ? `${puntualidad} %` : '—'}</text>
            <text x="74" y="96" textAnchor="middle" style={{ fontSize: 11, fill: 'var(--hist-text-muted)' }}>puntualidad</text>
        </svg>
    );
};

/** Línea de la puntualidad semana a semana. Una semana sin días trabajados es un hueco, no un 0. */
const LineaSemanal = ({ puntos }) => {
    const [ref, ancho] = useAncho(900);
    const alto = 130;
    const izq = 52;
    const der = 40;
    const w = Math.max(0, ancho - 28);
    const arriba = 18;
    const abajo = 24;
    const minimo = minimoEjePuntualidad(puntos.map((p) => p.valor));
    const y = (v) => arriba + ((100 - v) / (100 - minimo || 1)) * (alto - arriba - abajo);
    const x = (i) => izq + (puntos.length === 1 ? 0.5 : i / (puntos.length - 1)) * (w - izq - der);
    const guias = [];
    for (let v = 100; v >= minimo; v -= 10) guias.push(v);
    // Tramos continuos entre semanas con dato.
    const tramos = [];
    let actual = [];
    puntos.forEach((p, i) => {
        if (p.valor == null) { if (actual.length) tramos.push(actual); actual = []; } else actual.push(`${x(i)},${y(p.valor)}`);
    });
    if (actual.length) tramos.push(actual);
    return (
        <div ref={ref} className="hist-linea-caja">
            <svg width={w} height={alto} role="img" aria-label={`Puntualidad por semana: ${puntos.map((p) => `${p.etiqueta} ${p.valor != null ? `${p.valor} %` : 'sin días trabajados'}`).join('; ')}`}>
                {guias.map((v) => (
                    <g key={v}>
                        <line x1={izq} x2={w - der} y1={y(v)} y2={y(v)} stroke="var(--hist-row-line)" strokeWidth="1" />
                        <text x={izq - 8} y={y(v) + 4} textAnchor="end" style={{ fontSize: 11, fill: 'var(--hist-text-muted)' }}>{v} %</text>
                    </g>
                ))}
                {puntos.map((p, i) => (
                    <text key={p.etiqueta} x={x(i)} y={alto - 6} textAnchor="middle" style={{ fontSize: 11, fill: 'var(--hist-text-muted)' }}>{p.etiqueta}</text>
                ))}
                {tramos.map((t) => (
                    <polygon key={`a${t[0]}`} fill="var(--hist-accent)" fillOpacity="0.1"
                        points={`${t[0].split(',')[0]},${alto - abajo} ${t.join(' ')} ${t[t.length - 1].split(',')[0]},${alto - abajo}`} />
                ))}
                {tramos.map((t) => <polyline key={t[0]} points={t.join(' ')} fill="none" stroke="var(--hist-accent)" strokeWidth="2" />)}
                {puntos.map((p, i) => p.valor != null && (
                    <g key={`p${p.etiqueta}`}>
                        <circle cx={x(i)} cy={y(p.valor)} r="4.5" fill="var(--hist-accent)" stroke="var(--hist-surface)" strokeWidth="1.5">
                            <title>{`${p.etiqueta}: ${p.valor} % (${p.puntual} de ${p.trabajados} días trabajados)`}</title>
                        </circle>
                        <text x={x(i)} y={p.valor >= 95 ? y(p.valor) - 8 : y(p.valor) + 16} textAnchor="middle" style={{ fontSize: 11.5, fontWeight: 700, fill: 'var(--hist-text)' }}>{p.valor} %</text>
                    </g>
                ))}
            </svg>
        </div>
    );
};

// Foco atrapado dentro de la ventana: Tab y Mayús+Tab dan la vuelta.
const ENFOCABLES = 'a[href], button:not([disabled]), select, input, [tabindex]:not([tabindex="-1"])';

/**
 * Estadística de una persona en el histórico (asistencia.md §105 y §106): dona del mes hasta hoy, evolución semanal de
 * la puntualidad y, semana por semana (lunes a domingo, completa aunque cruce de mes), sus días y conteos. Se abre con un
 * clic en su nombre, en el histórico de jefes, directores y coordinadores y en el de financiera y Workforce.
 * `hrefDia(fecha)` = su trazabilidad; `origen` = el botón del nombre, que recupera el foco al cerrar.
 */
const EstadisticaEmpleadoModal = ({ empleado, periodo, hoy, hrefDia, onClose, origen }) => {
    const ventana = useRef(null);
    useEffect(() => {
        const previo = origen || document.activeElement;
        ventana.current?.querySelector('.hist-modal-cerrar')?.focus();
        // En captura: cierra solo esta ventana, no la de la campaña que pueda haber debajo (financiera).
        const teclas = (e) => {
            if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
            if (e.key !== 'Tab' || !ventana.current) return;
            const lista = [...ventana.current.querySelectorAll(ENFOCABLES)];
            if (lista.length === 0) return;
            const [primero, ultimo] = [lista[0], lista[lista.length - 1]];
            if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
            else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
        };
        window.addEventListener('keydown', teclas, true);
        return () => {
            window.removeEventListener('keydown', teclas, true);
            if (previo && document.contains(previo)) previo.focus();
        };
    }, [onClose, origen]);

    const semanas = useMemo(() => semanasDelMes(periodo), [periodo]);
    const mes = useMemo(() => estadisticaDias(empleado.dias || [], hoy), [empleado, hoy]);
    const porSemana = useMemo(() => semanas.map((s) => ({ semana: s, est: estadisticaDias(diasDeSemana(empleado, s), hoy) })), [semanas, empleado, hoy]);
    const diaDe = useMemo(() => Object.fromEntries(diasConSemanas(empleado).map((d) => [d.fecha, d])), [empleado]);
    const enCurso = hoy.slice(0, 7) === periodo;

    const conteos = CATEGORIAS_DIA.map((c) => ({ id: c.id, n: mes[c.id] })).filter((c) => c.n > 0);
    const totalDias = conteos.reduce((a, c) => a + c.n, 0);
    const pct = (n) => (totalDias > 0 ? Math.round((n / totalDias) * 100) : 0);
    const puntosLinea = porSemana.filter(({ semana }) => semana.lunes <= hoy)
        .map(({ semana, est }) => ({ etiqueta: `S${semana.numero} · ${rango(semana)}`, valor: est.puntualidad, puntual: est.puntual, trabajados: est.dias_trabajados }));

    const [refTabla, anchoTabla] = useAncho(1260);
    const anchoDia = Math.max(44, Math.floor((anchoTabla - ANCHO_FIJO) / 7));

    // Tarjeta del resumen con el color de su estado (las clases de las pastillas solo ponen fondo y texto).
    const Tarjeta = ({ estilo, etiqueta, valor, sub }) => (
        <div className={`hist-tarjeta ${estilo ? `hist-est--${estilo}` : 'hist-tarjeta--neutra'}`}>
            <div className="hist-tarjeta-label">{etiqueta}</div>
            <div className="hist-tarjeta-valor">{valor}{sub != null && <small> {sub}</small>}</div>
        </div>
    );

    return createPortal(
        <div className="hist-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onClick={(e) => e.stopPropagation()}>
            <div ref={ventana} className="hist-modal" role="dialog" aria-modal="true" aria-label={`Estadística de ${nombrePropio(empleado.nombre)}`}>
                <div className="hist-modal-head">
                    <div>
                        <h2>{nombrePropio(empleado.nombre)}</h2>
                        <p>
                            {[empleado.documento && `CC ${Number(empleado.documento) ? Number(empleado.documento).toLocaleString('es-CO') : empleado.documento}`,
                                empleado.cargo && primeraMayuscula(empleado.cargo), empleado.centro_costo, `${nombrePeriodo(periodo)}${enCurso ? ', hasta hoy' : ''}`]
                                .filter(Boolean).join(' · ')}
                        </p>
                    </div>
                    <button type="button" className="hist-modal-cerrar" onClick={onClose} aria-label="Cerrar"><X size={20} strokeWidth={2} /></button>
                </div>

                <div className="hist-modal-body">
                    <div className="hist-resumen-persona">
                        <Dona conteos={conteos} puntualidad={mes.puntualidad} />
                        <div className="hist-tarjetas" title="Los % son sobre los días con estado del mes; la puntualidad del centro de la dona, sobre los días trabajados">
                            <Tarjeta estilo="puntual" etiqueta="Puntual" valor={mes.puntual} sub={`${pct(mes.puntual)} %`} />
                            <Tarjeta estilo="tarde" etiqueta="Llegó tarde" valor={mes.tarde} sub={`${pct(mes.tarde)} %`} />
                            <Tarjeta estilo="ausente" etiqueta="Ausente" valor={mes.ausente} sub={`${pct(mes.ausente)} %`} />
                            <Tarjeta estilo="novedad" etiqueta="Novedad RRHH" valor={mes.novedad} sub={`${pct(mes.novedad)} %`} />
                            <Tarjeta estilo="descanso" etiqueta="Descanso" valor={mes.descanso} sub={`${pct(mes.descanso)} %`} />
                            <Tarjeta estilo="libre" etiqueta="Libre · sin cerrar" valor={`${mes.libre} · ${mes.pendiente}`} />
                            <Tarjeta etiqueta="Tiempo tarde total" valor={mes.minutos_tarde > 0 ? tardeExacto(mes.segundos_tarde, mes.minutos_tarde) : '0'} />
                            <Tarjeta etiqueta="Horas · extra" valor={`${horasNum(mes.minutos_trabajados)} h`} sub={`${horasNum(mes.minutos_extra)} h extra`} />
                        </div>
                    </div>

                    <section className="hist-panel" aria-label="Evolución semanal de puntualidad">
                        <div className="hist-panel-head">
                            <h3 className="hist-panel-title"><BarChart3 size={16} strokeWidth={2} aria-hidden="true" /> Evolución semanal de puntualidad</h3>
                        </div>
                        {puntosLinea.some((p) => p.valor != null)
                            ? <LineaSemanal puntos={puntosLinea} />
                            : <p className="hist-nota">Sin días trabajados en el mes.</p>}
                    </section>

                    <section className="hist-panel" aria-label="Semana por semana">
                        <div className="hist-panel-head">
                            <h3 className="hist-panel-title"><CalendarDays size={16} strokeWidth={2} aria-hidden="true" /> Semana por semana</h3>
                            <div className="hist-leyenda" aria-hidden="true">
                                {[['puntual', 'Puntual'], ['tarde', 'Llegó tarde'], ['novedad', 'Novedad RRHH'], ['descanso', 'Descanso'], ['cambio', 'Cambio de turno']]
                                    .map(([id, t]) => <span key={id} className="hist-leyenda-item"><i className={`hist-punto hist-punto--${id}`} />{t}</span>)}
                            </div>
                        </div>
                        <div ref={refTabla}>
                        <table className="hist-semanas">
                            <colgroup>
                                <col style={{ width: ANCHO_SEMANA }} />
                                {DIAS.map((d) => <col key={d} />)}
                                {COLUMNAS.map(([t, w]) => <col key={t} style={{ width: w }} />)}
                                <col style={{ width: 80 }} /><col style={{ width: 84 }} /><col style={{ width: 56 }} /><col style={{ width: 54 }} /><col style={{ width: 62 }} />
                            </colgroup>
                            <thead>
                                <tr>
                                    <th style={{ textAlign: 'left', paddingLeft: 8 }}>Semana</th>
                                    {DIAS.map((d, i) => <th key={d} className={i === 6 ? 'hist-fin-dias' : undefined}>{d}</th>)}
                                    {COLUMNAS.map(([t]) => <th key={t}>{t}</th>)}
                                    <th>Puntualidad</th>
                                    <th>Tiempo tarde</th>
                                    <th>H. trab.</th>
                                    <th>H. extra</th>
                                    <th title="Días trabajados con un cambio de turno aprobado · días que vienen con una novedad aprobada">Cambios</th>
                                </tr>
                            </thead>
                            <tbody>
                                {porSemana.map(({ semana, est }) => (
                                    <tr key={semana.lunes}>
                                        <td className="hist-sem-nombre">
                                            <div style={{ fontWeight: 700 }}>S{semana.numero}</div>
                                            <div style={{ fontSize: 11, color: 'var(--hist-text-muted)' }}>{rango(semana)}</div>
                                        </td>
                                        {semana.fechas.map((f, i) => {
                                            const d = diaDe[f];
                                            const visual = estadoVisual(d && (d.fecha <= hoy || d.estado === 'programado') ? d : null);
                                            const fuera = !semana.enMes.includes(f);
                                            const texto = `${fechaCorta(f)} · ${visual.label}${d?.minutos_tarde > 0 ? ` · +${tardeExacto(d.segundos_tarde, d.minutos_tarde)}` : ''}${d?.hora_entrada ? ` · entró ${d.hora_entrada}` : ''}${d?.novedad_asistencia ? ` · ${textoNovedadAprobada(d.novedad_asistencia)}` : ''}${fuera ? ' · de otro mes: cuenta en la semana, no en el mes' : ''} · clic para ver la trazabilidad`;
                                            const clases = ['hist-est', 'hist-dia-persona', `hist-est--${visual.estilo}`, visual.conCambio ? 'hist-est--con-cambio' : '',
                                                visual.estilo === 'turno' && visual.tarde ? 'hist-est--turno-tarde' : '', fuera ? 'hist-est--otro-mes' : ''].filter(Boolean).join(' ');
                                            return (
                                                <td key={f} className={i === 6 ? 'hist-fin-dias' : undefined}>
                                                    <Link to={hrefDia(f)} className={clases} title={texto} aria-label={texto} style={f === hoy ? { outline: '2px solid var(--hist-focus)', outlineOffset: -2 } : undefined}>
                                                        <span className="hist-dia-n">{fuera ? fechaCorta(f) : Number(f.slice(8))}</span>
                                                        <span>{visual.estilo === 'vacio' ? '—' : textoQueCabe(visual, anchoDia - 6)}</span>
                                                    </Link>
                                                </td>
                                            );
                                        })}
                                        {COLUMNAS.map(([t, , id]) => <td key={t}><Cero v={est[id]} /></td>)}
                                        <td style={{ fontWeight: 700 }}>{est.puntualidad != null ? `${est.puntualidad} %` : <span className="hist-cero">—</span>}</td>
                                        <td><Cero v={est.minutos_tarde}>{est.minutos_tarde > 0 ? tardeExacto(est.segundos_tarde, est.minutos_tarde) : '0'}</Cero></td>
                                        <td><Cero v={est.minutos_trabajados}>{horasNum(est.minutos_trabajados)}</Cero></td>
                                        <td><Cero v={est.minutos_extra}>{horasNum(est.minutos_extra)}</Cero></td>
                                        <td><Cero v={est.cambios_turno + est.programados}>{`${est.cambios_turno} · ${est.programados}`}</Cero></td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <p className="hist-nota">
                            Las semanas van completas de lunes a domingo. Los días con borde punteado son de otro mes: cuentan en la semana,
                            no en el total de {nombrePeriodo(periodo).split(' ')[0].toLowerCase()}. Todo cuenta hasta hoy. Clic en un día abre su trazabilidad.
                        </p>
                        </div>
                    </section>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default EstadisticaEmpleadoModal;
