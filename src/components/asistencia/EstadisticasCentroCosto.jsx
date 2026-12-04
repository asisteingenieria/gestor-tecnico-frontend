import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Building2, BarChart3, CalendarDays } from 'lucide-react';
import { tardeExacto } from '../../utils/llegadaAsistencia';
import { semanasDelMes, CATEGORIAS_DIA, sumarEstadisticas } from '../../utils/historicoSemanas';
import { agregarPorCentro, composicion, ausentismo, fondoCalor, SEGMENTOS_COMPOSICION } from '../../utils/historicoVisual';

const num = (v, dec = 1) => (Number(v) || 0).toLocaleString('es-CO', { maximumFractionDigits: dec });
const pct1 = (v) => `${(Number(v) || 0).toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const personasTxt = (n) => `${n} persona${n === 1 ? '' : 's'}`;
const Cero = ({ v, children }) => <span className={Number(v) ? undefined : 'hist-cero'}>{children ?? num(v)}</span>;
const activar = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };
// Cuadrito de la leyenda de cada segmento de la composición.
const PUNTO = { puntual: 'puntual', tarde: 'tarde', ausente: 'ausente', novedad: 'novedad', descanso: 'descanso', pendiente: 'pendiente' };

// Ancho de un elemento, al día: decide si la etiqueta de un segmento cabe.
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

/**
 * Estadísticas por centro de costo del histórico (asistencia.md §105, §106.1 y §109, kit final): dos paneles lado a lado
 * —composición de los días (barras al 100 %) y ausentismo por semana (mapa de calor)— y debajo el panel con la tabla.
 * Un selector de periodo (todo el mes o una semana de lunes a domingo, completa aunque cruce de mes, hasta hoy) gobierna
 * composición y tabla y resalta su columna en el mapa. Las tres salen de la misma agregación (`agregarPorCentro`), así
 * las cifras coinciden. Un clic en un centro (barra, nombre o fila) filtra la grilla y un segundo clic quita el filtro
 * (`onElegir`); un clic en una celda del mapa filtra el centro y abre esa semana en la grilla (`onIrASemana`).
 * Recibe las personas ya filtradas por búsqueda y cargo, dentro del alcance del rol.
 */
const EstadisticasCentroCosto = ({ empleados, periodo, hoy, activo, onElegir, onIrASemana }) => {
    const semanas = useMemo(() => semanasDelMes(periodo), [periodo]);
    const [semanaId, setSemanaId] = useState('');
    const semana = semanas.find((s) => s.lunes === semanaId) || null;

    const centros = useMemo(() => agregarPorCentro(empleados, semanas, hoy), [empleados, semanas, hoy]);
    // La estadística de cada centro en el periodo elegido: la usan la composición y la tabla.
    const filas = useMemo(() => centros.map((c) => ({ ...c, est: semana ? c.semanas[semana.lunes] : c.mes })), [centros, semana]);
    const total = useMemo(() => sumarEstadisticas(filas.map((f) => f.est)), [filas]);
    const elegir = (centro) => onElegir(activo === centro ? '' : centro);
    const nombrePeriodo = semana ? `Semana ${semana.numero} · ${semana.etiqueta}` : 'Todo el mes';
    const sinDatos = filas.every((f) => composicion(f.est).total === 0)
        && centros.every((c) => Object.values(c.semanas).every((e) => ausentismo(e) == null));

    const celdas = (est) => (
        <>
            <td>{est.puntualidad != null ? `${est.puntualidad} %` : <span className="hist-cero">—</span>}</td>
            <td><Cero v={est.dias_trabajados} /></td>
            {CATEGORIAS_DIA.map((c) => <td key={c.id}><Cero v={est[c.id]} /></td>)}
            <td><Cero v={est.minutos_tarde}>{est.minutos_tarde > 0 ? tardeExacto(est.segundos_tarde, est.minutos_tarde) : '0'}</Cero></td>
            <td><Cero v={est.minutos_trabajados}>{num(est.minutos_trabajados / 60)}</Cero></td>
            <td><Cero v={est.minutos_extra}>{num(est.minutos_extra / 60)}</Cero></td>
        </>
    );

    return (
        <>
            <div className="hist-dos">
                <section className="hist-panel" aria-label="Composición de los días">
                    <div className="hist-panel-head">
                        <h3 className="hist-panel-title"><BarChart3 size={16} strokeWidth={2} aria-hidden="true" /> Composición de los días</h3>
                        <span className="hist-panel-extra">{nombrePeriodo}</span>
                    </div>
                    {sinDatos ? <p className="hist-nota" style={{ padding: '12px 0' }}>Sin datos en este periodo.</p>
                        : <Composicion filas={filas} activo={activo} onElegir={elegir} />}
                </section>
                <section className="hist-panel" aria-label="Ausentismo por semana">
                    <div className="hist-panel-head">
                        <h3 className="hist-panel-title"><CalendarDays size={16} strokeWidth={2} aria-hidden="true" /> Ausentismo por semana</h3>
                        <span className="hist-panel-extra">% de días con estado</span>
                    </div>
                    {sinDatos ? <p className="hist-nota" style={{ padding: '12px 0' }}>Sin datos en este periodo.</p>
                        : <MapaCalor centros={centros} semanas={semanas} hoy={hoy} activo={activo} seleccion={semana?.lunes} onElegir={elegir} onIrASemana={onIrASemana} />}
                </section>
            </div>

            <section className="hist-panel" aria-label="Estadísticas por centro de costo">
                <div className="hist-panel-head">
                    <h3 className="hist-panel-title"><Building2 size={16} strokeWidth={2} aria-hidden="true" /> Estadísticas por centro de costo</h3>
                    <div className="hist-panel-extra">
                        {activo && <button type="button" className="hist-btn" onClick={() => onElegir('')}>Ver todos los centros</button>}
                        <select className="hist-select" value={semanaId} onChange={(e) => setSemanaId(e.target.value)} aria-label="Periodo de la composición y la tabla">
                            <option value="">Todo el mes</option>
                            {semanas.map((s) => <option key={s.lunes} value={s.lunes} disabled={s.lunes > hoy}>Semana {s.numero} · {s.etiqueta}</option>)}
                        </select>
                    </div>
                </div>
                <div style={{ overflowX: 'auto', padding: '4px 14px 14px' }}>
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
                                        onClick={() => elegir(f.centro)} onKeyDown={activar(() => elegir(f.centro))}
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
        </>
    );
};

// "Composición de los días": barras apiladas al 100 % por centro. El ancho es proporcional al valor real; la etiqueta
// (% entero, que suman 100 por fila) va dentro solo si cabe, y los segmentos sin etiqueta quedan en la nota de abajo.
const Composicion = ({ filas, activo, onElegir }) => {
    const [refBarra, anchoBarra] = useAncho(500);
    const sinEtiqueta = [];
    const contenido = filas.map((f, i) => {
        const c = composicion(f.est);
        const espacio = anchoBarra - 3 * Math.max(0, c.segmentos.length - 1);
        const aria = `${f.centro}, ${personasTxt(f.personas)}: ${c.total ? c.segmentos.map((s) => `${s.label} ${s.entero} %`).join(', ') : 'sin días con estado'}`;
        return (
            <button key={f.centro} type="button" className={`hist-comp-fila${activo === f.centro ? ' hist-elegido' : ''}`}
                onClick={() => onElegir(f.centro)} aria-pressed={activo === f.centro} aria-label={`${aria}. Clic para filtrar la grilla`}>
                <span style={{ minWidth: 0 }}>
                    <span className="hist-comp-centro" style={{ display: 'block' }}>{f.centro}</span>
                    <span className="hist-comp-personas">{personasTxt(f.personas)}</span>
                </span>
                <span className="hist-comp-barra" ref={i === 0 ? refBarra : undefined}>
                    {c.total === 0 && <span className="hist-est hist-est--suave" style={{ flex: 1 }}>Sin días con estado</span>}
                    {c.segmentos.map((s) => {
                        const texto = `${s.entero} %`;
                        const cabe = (s.exacto / 100) * espacio >= texto.length * 7.5 + 10;
                        if (!cabe) sinEtiqueta.push(`${s.label}: ${f.centro} ${pct1(s.exacto)}`);
                        return (
                            <span key={s.id} className={`hist-est hist-est--${s.estilo}`} style={{ flex: `${s.exacto} 1 0` }}
                                title={`${f.centro} · ${s.label}: ${s.dias} día${s.dias === 1 ? '' : 's'} · ${pct1(s.exacto)} · ${personasTxt(f.personas)}`}>
                                {cabe ? texto : ''}
                            </span>
                        );
                    })}
                </span>
            </button>
        );
    });
    return (
        <div className="hist-graficas">
            {contenido}
            <div className="hist-comp-leyenda" aria-label="Colores de la composición">
                {SEGMENTOS_COMPOSICION.map((s) => <span key={s.id}><i className={`hist-punto hist-punto--${PUNTO[s.id]}`} aria-hidden="true" />{s.label}</span>)}
            </div>
            {sinEtiqueta.length > 0 && <p className="hist-comp-nota">Sin etiqueta en la barra: {sinEtiqueta.join(' · ')}</p>}
        </div>
    );
};

// "Ausentismo por semana": centros × todas las semanas del mes, días ausentes / días con estado (semana completa, hasta
// hoy). Fondo continuo rgba(214, 60, 50, 0,08 + valor × 0,57), siempre con el número; la semana en curso "parcial" y la
// futura un bloque suave con "—".
const MapaCalor = ({ centros, semanas, hoy, activo, seleccion, onElegir, onIrASemana }) => (
    <div className="hist-graficas" style={{ overflowX: 'auto' }}>
        <table className="hist-calor">
            <thead>
                <tr>
                    <th scope="col">Centro de costo</th>
                    {semanas.map((s) => {
                        const enCurso = s.lunes <= hoy && hoy <= s.domingo;
                        return (
                            <th key={s.lunes} scope="col" className={seleccion === s.lunes ? 'hist-calor-sel' : undefined} title={`Semana ${s.numero}: ${s.etiqueta}`}>
                                S{s.numero}{enCurso && <span className="hist-calor-parcial"> · parcial</span>}
                            </th>
                        );
                    })}
                </tr>
            </thead>
            <tbody>
                {centros.map((c) => (
                    <tr key={c.centro}>
                        <th scope="row" className={activo === c.centro ? 'hist-elegido' : undefined}
                            tabIndex={0} onClick={() => onElegir(c.centro)} onKeyDown={activar(() => onElegir(c.centro))}
                            aria-pressed={activo === c.centro} title="Clic para filtrar la grilla a este centro">
                            {c.centro}
                        </th>
                        {semanas.map((s) => {
                            const sel = seleccion === s.lunes ? ' hist-calor-sel' : '';
                            if (s.lunes > hoy) {
                                return <td key={s.lunes} className={`hist-calor-futura${sel}`} title={`${c.centro} · semana ${s.numero} (${s.etiqueta}): todavía no llega`}>—</td>;
                            }
                            const est = c.semanas[s.lunes];
                            const valor = ausentismo(est);
                            const dias = est.puntual + est.tarde + est.ausente + est.novedad + est.descanso + est.libre + est.pendiente;
                            const texto = valor == null
                                ? `${c.centro} · semana ${s.numero} (${s.etiqueta}): sin días con estado · ${personasTxt(c.personas)}`
                                : `${c.centro} · semana ${s.numero} (${s.etiqueta}): ${Math.round(valor)} % · ${est.ausente} ausencia${est.ausente === 1 ? '' : 's'} de ${dias} días · ${personasTxt(c.personas)}`;
                            const ir = () => onIrASemana?.(c.centro, s.lunes);
                            return (
                                <td key={s.lunes} className={`hist-calor-celda${sel}`} tabIndex={0}
                                    style={{ background: valor == null ? 'var(--hist-soft)' : fondoCalor(valor) }}
                                    title={`${texto} · clic para verla en la grilla`} aria-label={`${texto}. Clic para verla en la grilla`}
                                    onClick={ir} onKeyDown={activar(ir)}>
                                    {valor == null ? '—' : `${Math.round(valor)} %`}
                                </td>
                            );
                        })}
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
);

export default EstadisticasCentroCosto;
