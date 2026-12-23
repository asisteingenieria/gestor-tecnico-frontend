import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Info, CalendarDays } from 'lucide-react';
import { vistaHorasExtraService } from '../../services/api';
import { CLASES, fmtH, fmtNum, fmtPesos, fmtPct, fmtMin, fmtDia, fmtInstante, nombrePeriodo, iniciales, claseCampania, errorDe, textoOrigen, textoCumplimientoHx, esDelTipo, lunesDe } from './formatoHx';
import { BadgeEstado, Tramos, ErrorBloque, Esqueleto } from './piezasHx';

// Panel del empleado de la vista de horas extra (§170): su mes por clase y la línea de tiempo de cada solicitud y de
// cada domingo o festivo de su malla. Se pide al abrirlo, no antes.

const nombre = (t) => (t ? String(t) : '—');

const Linea = ({ l }) => {
    const franja = l.hora_inicio && l.hora_fin ? `${String(l.hora_inicio).slice(0, 5)}–${String(l.hora_fin).slice(0, 5)}` : null;
    const esMalla = l.tipo === 'malla';
    if (l.tipo === 'turno') return <LineaTurno l={l} franja={franja} />;
    const ocurrida = ['cumplida', 'parcial', 'no_cumplida'].includes(l.estado);
    return (
        <article className="hx-linea">
            <div className="hx-linea-head">
                <span>{fmtDia(l.fecha)}{franja && <span className="hx-muted" style={{ fontWeight: 500 }}> · {franja}</span>}
                    {esMalla && <span className="hx-muted" style={{ fontWeight: 500 }}> · {l.tipo_dia === 'festivo' ? 'festivo' : 'domingo'} de la malla</span>}
                </span>
                <BadgeEstado estado={l.estado} />
            </div>
            <div className="hx-linea-body">
                {l.estado === 'pendiente' && !l.tramos?.length ? <span className="hx-muted">Los tramos se clasifican al aprobarla.</span> : <Tramos tramos={l.tramos} />}
                {l.motivo && <q className="hx-muted">{l.motivo}</q>}
                {esMalla ? (
                    <div className="hx-muted">
                        Programadas {fmtMin(l.minutos_programados)} · trabajadas {fmtMin(l.minutos_trabajados)} · pagadas {fmtMin((l.pagados || []).reduce((a, t) => a + t.minutos, 0))}
                        {' · '}{l.sin_descanso ? 'sin descanso en la semana: se paga como extra dominical' : 'con descanso en la semana'}
                        {(l.entrada || l.ultimo_registro) && <div>Llegó {l.entrada || '—'} · último registro {l.ultimo_registro || '—'}{l.ultimo_origen ? ` (${textoOrigen(l.ultimo_origen)})` : ''}</div>}
                    </div>
                ) : (
                    <ol className="hx-pasos">
                        <li>Solicitó <b>{nombre(l.solicitante)}</b><small>{fmtInstante(l.solicitado_en)}{l.minutos_solicitados ? ` · ${fmtMin(l.minutos_solicitados)}` : ''}</small></li>
                        {['rechazada', 'cancelada'].includes(l.estado) ? (
                            <li>{l.estado === 'rechazada' ? 'Rechazó' : 'Cancelada'} {l.estado === 'rechazada' && <b>{nombre(l.aprobador)}</b>}
                                <small>{fmtInstante(l.decidido_en)}{l.comentario_director ? ` · "${l.comentario_director}"` : ''}</small></li>
                        ) : l.estado !== 'pendiente' && (
                            <li>{l.aprobador ? <>Aprobó y dejó los tramos <b>{l.aprobador}</b></> : 'Aprobada'}
                                <small>{fmtInstante(l.decidido_en)}{l.minutos_aprobados != null ? ` · ${fmtMin(l.minutos_aprobados)} aprobadas` : ''}{l.comentario_director ? ` · "${l.comentario_director}"` : ''}</small></li>
                        )}
                        {(ocurrida || l.estado === 'por_cumplir') && (
                            <li>Cumplimiento
                                <small>{textoCumplimientoHx(l)}
                                    {(l.entrada || l.ultimo_registro) && ` · llegó ${l.entrada || '—'} · último registro ${l.ultimo_registro || '—'}${l.ultimo_origen ? ` (${textoOrigen(l.ultimo_origen)})` : ''}`}</small></li>
                        )}
                    </ol>
                )}
                {l.novedad && (
                    <div className="hx-aviso"><Info size={16} strokeWidth={1.9} aria-hidden="true" />
                        <span>Novedad de RRHH: {typeof l.novedad === 'string' ? l.novedad : (l.novedad.tipo || l.novedad.nombre || 'registrada')}{l.estado === 'no_cumplida' ? '. Explica por qué no se cumplió.' : ''}</span></div>
                )}
            </div>
        </article>
    );
};

// Un día de turno con noche (§173): la franja nocturna, lo que se paga y la marcación.
const LineaTurno = ({ l, franja }) => (
    <article className="hx-linea">
        <div className="hx-linea-head">
            <span>{fmtDia(l.fecha)}{franja && <span className="hx-muted" style={{ fontWeight: 500 }}> · turno {franja}</span>}
                {l.noche_desde && <span className="hx-muted" style={{ fontWeight: 500 }}> · noche desde las {l.noche_desde}</span>}
                {l.tipo_dia && l.tipo_dia !== 'ordinario' && <span className="hx-muted" style={{ fontWeight: 500 }}> · {l.tipo_dia}</span>}</span>
            <BadgeEstado estado={l.estado} />
        </div>
        <div className="hx-linea-body">
            <Tramos tramos={l.pagados} />
            <div className="hx-muted">
                {fmtMin(l.minutos_rn)} de noche trabajadas de {fmtMin(l.minutos_programados)} programadas
                {(l.entrada || l.ultimo_registro) && <div>Llegó {l.entrada || '—'} · último registro {l.ultimo_registro || '—'}{l.ultimo_origen ? ` (${textoOrigen(l.ultimo_origen)})` : ''}</div>}
            </div>
        </div>
    </article>
);

// Los días de turno nocturno van agrupados por semana, para no llenar la línea de tiempo; se abren con un clic.
function conSemanas(lineas) {
    const salida = [];
    const semanas = new Map();
    for (const l of lineas) {
        if (l.tipo !== 'turno') {
            salida.push(l);
            continue;
        }
        const lunes = lunesDe(l.fecha);
        if (!semanas.has(lunes)) {
            const s = { clave: `sem-${lunes}`, semana: lunes, lineas: [] };
            semanas.set(lunes, s);
            salida.push(s);
        }
        semanas.get(lunes).lineas.push(l);
    }
    return salida;
}

const SemanaTurno = ({ s }) => (
    <details className="hx-linea">
        <summary className="hx-linea-head" style={{ cursor: 'pointer' }}>
            <span>Semana del {fmtDia(s.semana)} · turno nocturno · {s.lineas.length} {s.lineas.length === 1 ? 'día' : 'días'}</span>
            <b>RN {fmtMin(s.lineas.reduce((a, l) => a + (l.minutos_rn || 0), 0))}</b>
        </summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
            {s.lineas.map((l) => <Linea key={l.clave} l={l} />)}
        </div>
    </details>
);

/** Contenido del panel: lo usa el panel lateral y la vista del empleado (que solo se ve a sí mismo). */
export const ContenidoEmpleado = ({ id, params, sinCabecera = false, onDatos }) => {
    const [datos, setDatos] = useState(null);
    const [error, setError] = useState(null);
    const [tipo, setTipo] = useState('todas');
    const clave = JSON.stringify(params);

    const cargar = useCallback(() => {
        setDatos(null);
        setError(null);
        const ctl = new AbortController();
        vistaHorasExtraService.getEmpleado(id, JSON.parse(clave), { signal: ctl.signal })
            .then(({ data }) => { setDatos(data); onDatos?.(data); })
            .catch((e) => { if (e.name !== 'CanceledError') setError(errorDe(e)); });
        return () => ctl.abort();
    }, [id, clave]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => cargar(), [cargar]);

    if (error) return <ErrorBloque error={error} onReintentar={cargar} />;
    if (!datos) {
        return (
            <div className="hx-drawer-body" aria-busy="true">
                <Esqueleto alto={18} ancho="60%" /><Esqueleto alto={70} /><Esqueleto alto={140} /><Esqueleto alto={120} />
            </div>
        );
    }
    const { empleado: e, resumen: r, por_clase: porClase, lineas, con_dinero: conDinero } = datos;
    const visibles = conSemanas(lineas.filter((l) => esDelTipo(l, tipo)));
    return (
        <>
            {!sinCabecera && null}
            <div className="hx-drawer-body">
                <div className="hx-datos">
                    <span>Coordinador: <b>{nombre(e.jefe_inmediato)}</b></span>
                    <span>Jefe de área: <b>{nombre(e.jefe_area)}</b></span>
                    <span>Director: <b>{nombre(e.director_area)}</b></span>
                    {conDinero && <span>Sueldo: <b>{e.salario ? fmtPesos(e.salario) : 'Sin salario'}</b></span>}
                    {conDinero && <span>Valor hora: <b>{e.salario ? fmtPesos(e.valor_hora) : '—'}</b></span>}
                </div>
                {!r ? (
                    <div className="hx-vacio"><CalendarDays size={36} strokeWidth={1.5} /><h3>Sin horas extra en el periodo</h3>
                        <p>No hay horas extra ni domingos o festivos de malla en {nombrePeriodo(datos.periodo).toLowerCase()}.</p></div>
                ) : (
                    <>
                        <div className="hx-tarjetas">
                            <div className="hx-tarjeta"><span>Aprobadas</span><b>{fmtH(r.minutos_aprobados / 60)}</b><small>{r.solicitudes} solicitudes{r.dias_malla ? ` · ${r.dias_malla} de malla` : ''}</small></div>
                            <div className="hx-tarjeta"><span>Cumplidas</span><b>{fmtH(r.total_horas)}</b><small>se paga solo esto</small></div>
                            <div className="hx-tarjeta"><span>Por cumplir</span><b>{fmtH(r.por_cumplir_horas)}</b><small>{r.por_cumplir} aún no ocurren</small></div>
                            <div className="hx-tarjeta"><span>Cumplimiento</span><b>{fmtPct(r.cumplimiento_pct)}</b><small>de lo aprobado ya ocurrido</small></div>
                        </div>
                        <section>
                            <h3 className="hx-sec-tit" style={{ marginBottom: 6 }}>Resumen del mes por clase</h3>
                            <div className="hx-resumen-clase">
                                {porClase.map((c) => {
                                    const k = CLASES.find((x) => x.clase === c.clase);
                                    return (
                                        <div key={c.clase} className={`hx-c-${c.clase} ${c.horas ? '' : 'is-cero'}`}>
                                            <i className="hx-punto" aria-hidden="true" />
                                            <span><b>{k.corto}</b> {k.nombre}</span>
                                            <span className="hx-num">{fmtNum(c.horas)} h</span>
                                            <span className="hx-num">{conDinero ? fmtPesos(c.dinero) : ''}</span>
                                        </div>
                                    );
                                })}
                                <div className="hx-total"><span /><span>Total del mes</span><span className="hx-num">{fmtNum(r.total_horas)} h</span>
                                    <span className="hx-num">{conDinero ? (r.sin_salario ? '—' : fmtPesos(r.total_dinero)) : ''}</span></div>
                            </div>
                        </section>
                    </>
                )}
                {lineas.length > 0 && <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="hx-sec-tit">
                        <span>Línea de tiempo</span>
                        <div className="hx-seg" role="group" aria-label="Qué mostrar" style={{ height: 32 }}>
                            {[['todas', 'Todas'], ['solicitadas', 'Solicitadas'], ['malla', 'Malla'], ['turno', 'Noche']].map(([v, t]) => (
                                <button key={v} type="button" aria-pressed={tipo === v} onClick={() => setTipo(v)}>{t}</button>
                            ))}
                        </div>
                    </div>
                    {visibles.length === 0 ? <p className="hx-muted" style={{ fontSize: 13 }}>Nada que mostrar con este filtro.</p>
                        : visibles.map((l) => (l.semana ? <SemanaTurno key={l.clave} s={l} /> : <Linea key={l.clave} l={l} />))}
                </section>}
            </div>
        </>
    );
};

/** Panel lateral: Esc o clic afuera lo cierra; el foco queda dentro y vuelve a la fila al cerrar. */
const PanelEmpleadoHx = ({ fila, params, onCerrar }) => {
    const ref = useRef(null);
    const [datos, setDatos] = useState(null);
    useEffect(() => {
        const previo = document.activeElement;
        ref.current?.querySelector('.hx-cerrar')?.focus();
        const tecla = (ev) => {
            if (ev.key === 'Escape') onCerrar();
            if (ev.key !== 'Tab' || !ref.current) return;
            const f = [...ref.current.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled);
            if (!f.length) return;
            if (ev.shiftKey && document.activeElement === f[0]) { ev.preventDefault(); f[f.length - 1].focus(); }
            else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
        };
        document.addEventListener('keydown', tecla);
        return () => { document.removeEventListener('keydown', tecla); previo?.focus?.(); };
    }, [onCerrar]);
    const e = datos?.empleado || fila;
    return (
        <>
            <div className="hx-velo" onClick={onCerrar} aria-hidden="true" />
            <aside className="hx-drawer" ref={ref} role="dialog" aria-modal="true" aria-label={`Horas extra de ${e.nombre}`}>
                <header className="hx-drawer-head">
                    <span className="hx-avatar">{iniciales(e.nombre)}</span>
                    <div style={{ minWidth: 0 }}>
                        <h2 className="hx-display">{e.nombre}</h2>
                        <p>CC {e.documento || '—'} · {e.cargo || 'Sin cargo'} · {nombrePeriodo(params.periodo)}</p>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {e.campania && <span className={`hx-camp ${claseCampania(e.campania)}`}>{e.campania}</span>}
                            {e.centro_costo && <span className="hx-camp">{e.centro_costo}</span>}
                        </div>
                    </div>
                    <button type="button" className="hx-cerrar" onClick={onCerrar} aria-label="Cerrar el panel"><X size={18} strokeWidth={2} /></button>
                </header>
                <ContenidoEmpleado id={fila.users_company_id} params={params} onDatos={setDatos} />
            </aside>
        </>
    );
};

export default PanelEmpleadoHx;
