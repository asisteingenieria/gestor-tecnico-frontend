import React, { useCallback, useState } from 'react';
import { ChevronRight, ChevronDown, ChevronLeft, ListTree, Info, ChevronsUpDown, Columns, Building2, Plus, FileText } from 'lucide-react';
import { vistaHorasExtraService } from '../../services/api';
import { CLASES, AGRUPAR, fmtNum, fmtPesos, fmtPct, fmtMin, fmtDia, iniciales, claseCampania, textoTarifa, errorDe, textoOrigen, textoCumplimientoHx, esDelTipo } from './formatoHx';
import { BadgeEstado, Tramos, Tip, BotonMenu, ErrorBloque, Esqueleto } from './piezasHx';

// Tabla agrupada de la vista de horas extra (§170): grupos ya sumados por el servidor, paginados; las personas de un
// grupo y el detalle de una persona se piden solo al abrirlos.

const POR_GRUPO = 5;
const Horas = ({ v }) => (Number(v) ? fmtNum(v) : <span className="hx-tenue" aria-label="cero">–</span>);

const Cumplimiento = ({ pct }) => (
    <span className="hx-cumpl">
        <span className="hx-cumpl-barra" aria-hidden="true"><i style={{ width: `${Math.min(100, pct || 0)}%` }} /></span>
        <b style={{ minWidth: 44, textAlign: 'right' }}>{fmtPct(pct)}</b>
    </span>
);

function textoCumplimiento(l) {
    if (l.tipo === 'malla') return `${fmtMin((l.pagados || []).reduce((a, t) => a + t.minutos, 0))} pagadas`;
    if (l.tipo === 'turno') return `${fmtMin(l.minutos_rn)} de ${fmtMin(l.minutos_programados)} de noche`;
    return textoCumplimientoHx(l);
}
function textoMarcacion(l) {
    if (l.novedad) return <span><FileText size={13} strokeWidth={1.9} style={{ verticalAlign: -2 }} aria-hidden="true" /> Novedad RRHH: {l.novedad}</span>;
    const partes = [];
    if (l.entrada || l.ultimo_registro) partes.push(`Llegó ${l.entrada || '—'} · último registro ${l.ultimo_registro || '—'}${l.ultimo_origen ? ` (${textoOrigen(l.ultimo_origen)})` : ''}`);
    if (l.tipo === 'malla') partes.push(l.sin_descanso ? 'sin descanso en la semana' : 'con descanso en la semana');
    return partes.join(' · ') || <span className="hx-muted">—</span>;
}

/** Columnas numéricas de una fila (persona, grupo o total). */
const Celdas = ({ t, empl, conDinero, ocultas, sinSalario, valorHora }) => (
    <>
        <td className="hx-num">{empl ?? ''}</td>
        {!ocultas.has('clases') && CLASES.map((c) => <td key={c.clase} className="hx-num"><Horas v={t[c.clase]} /></td>)}
        <td className="hx-num"><b>{fmtNum(t.total_horas)}</b></td>
        {!ocultas.has('cumplimiento') && <td className="hx-num"><Cumplimiento pct={t.cumplimiento_pct} /></td>}
        {conDinero && !ocultas.has('valor_hora') && <td className="hx-num hx-muted">{valorHora === undefined ? '—' : sinSalario ? 'Sin salario' : fmtPesos(valorHora)}</td>}
        {conDinero && !ocultas.has('costo') && <td className="hx-num"><b>{sinSalario ? '—' : fmtPesos(t.total_dinero)}</b></td>}
    </>
);

function useCargas(params) {
    // Personas de cada grupo (clave → { lista, paginacion, cargando, error }) y detalle de cada persona.
    const [grupos, setGrupos] = useState({});
    const [detalles, setDetalles] = useState({});
    const cargarGrupo = useCallback(async (clave, extra, page = 1) => {
        setGrupos((g) => ({ ...g, [clave]: { ...(g[clave] || { lista: [] }), cargando: true, error: null } }));
        try {
            const { data } = await vistaHorasExtraService.getEmpleados({ ...params, ...extra, page, por_pagina: POR_GRUPO });
            setGrupos((g) => ({ ...g, [clave]: { lista: page === 1 ? data.empleados : [...(g[clave]?.lista || []), ...data.empleados], paginacion: data.paginacion, cargando: false } }));
        } catch (e) {
            setGrupos((g) => ({ ...g, [clave]: { ...(g[clave] || { lista: [] }), cargando: false, error: errorDe(e) } }));
        }
    }, [params]);
    const cargarDetalle = useCallback(async (id) => {
        setDetalles((d) => ({ ...d, [id]: { cargando: true } }));
        try {
            const { data } = await vistaHorasExtraService.getEmpleado(id, { periodo: params.periodo, desde: params.desde, hasta: params.hasta });
            const lineas = data.lineas.filter((l) => esDelTipo(l, params.tipo)
                && (!params.estados || params.estados.split(',').includes(l.estado)));
            setDetalles((d) => ({ ...d, [id]: { lineas } }));
        } catch (e) {
            setDetalles((d) => ({ ...d, [id]: { error: errorDe(e) } }));
        }
    }, [params]);
    return { grupos, detalles, cargarGrupo, cargarDetalle };
}

const TablaHx = ({ datos, error, onReintentar, params, agrupar, onAgrupar, conDinero, tarifa, onAbrirEmpleado, onPagina, compacto }) => {
    const [abiertos, setAbiertos] = useState(new Set());
    const [ocultas, setOcultas] = useState(new Set());
    const { grupos: cargas, detalles, cargarGrupo, cargarDetalle } = useCargas(params);

    const alternar = (clave, alAbrir) => {
        setAbiertos((s) => {
            const n = new Set(s);
            if (n.has(clave)) n.delete(clave);
            else { n.add(clave); alAbrir?.(); }
            return n;
        });
    };
    const abrirGrupo = (clave, extra) => alternar(clave, () => { if (!cargas[clave]) cargarGrupo(clave, extra); });
    const abrirEmpleado = (id) => alternar(`e:${id}`, () => { if (!detalles[id]) cargarDetalle(id); });

    const columnasClase = ocultas.has('clases') ? 0 : CLASES.length;
    const nCols = 3 + columnasClase + (ocultas.has('cumplimiento') ? 0 : 1) + (conDinero ? 2 - ['valor_hora', 'costo'].filter((k) => ocultas.has(k)).length : 0);

    const expandirTodo = () => {
        if (!datos?.grupos) return;
        const todos = abiertos.size > 0;
        if (todos) { setAbiertos(new Set()); return; }
        const n = new Set();
        for (const g of datos.grupos) {
            n.add(`g:${g.clave}`);
            if (!g.subgrupos && !cargas[`g:${g.clave}`]) cargarGrupo(`g:${g.clave}`, { agrupar, grupo: g.clave });
        }
        setAbiertos(n);
    };

    // ---- filas -------------------------------------------------------------------------------------------------
    const filaEmpleado = (f, nivel) => {
        const clave = `e:${f.users_company_id}`;
        const abierto = abiertos.has(clave);
        const det = detalles[f.users_company_id];
        return (
            <React.Fragment key={`${nivel}-${f.users_company_id}`}>
                <tr className="hx-fila-emp" aria-level={nivel} aria-expanded={abierto} onClick={() => onAbrirEmpleado(f)}
                    tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onAbrirEmpleado(f); if (e.key === ' ') { e.preventDefault(); abrirEmpleado(f.users_company_id); } }}>
                    <td style={{ paddingLeft: 10 + (nivel - 1) * 22 }}>
                        <div className="hx-nombre">
                            <button type="button" className="hx-chev" aria-label={abierto ? 'Ocultar sus horas extra' : 'Ver sus horas extra'} aria-expanded={abierto}
                                onClick={(e) => { e.stopPropagation(); abrirEmpleado(f.users_company_id); }}>
                                {abierto ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>
                            <span className="hx-avatar" aria-hidden="true">{iniciales(f.nombre)}</span>
                            <span style={{ minWidth: 0 }}>
                                <span className="hx-nombre-t">{f.nombre}</span>
                                <span className="hx-nombre-s" style={{ display: 'block' }}>CC {f.documento || '—'} · {f.cargo || 'Sin cargo'}</span>
                            </span>
                        </div>
                    </td>
                    <Celdas t={f} conDinero={conDinero} ocultas={ocultas} sinSalario={f.sin_salario} valorHora={f.valor_hora} />
                </tr>
                {abierto && (
                    <tr className="hx-detalle"><td colSpan={nCols}>
                        {det?.error ? <ErrorBloque error={det.error} onReintentar={() => cargarDetalle(f.users_company_id)} />
                            : !det?.lineas ? <Esqueleto alto={60} />
                                : det.lineas.length === 0 ? <p className="hx-muted" style={{ margin: 8 }}>Sin horas extra con estos filtros.</p> : (
                                    <table>
                                        <thead><tr><th>Fecha</th><th>Franja</th><th>Tramos (clasificados por el sistema)</th><th>Estado</th><th>Cumplimiento</th><th>Marcación / novedad</th></tr></thead>
                                        <tbody>{det.lineas.map((l) => (
                                            <tr key={l.clave}>
                                                <td className="hx-dl">{fmtDia(l.fecha)}</td>
                                                <td className="hx-dl">{l.hora_inicio && l.hora_fin ? `${String(l.hora_inicio).slice(0, 5)}–${String(l.hora_fin).slice(0, 5)}` : '—'}</td>
                                                <td className="hx-dl">{l.estado === 'pendiente' && !l.tramos?.length ? <span className="hx-muted">Se clasifican al aprobarla</span> : <Tramos tramos={l.tipo === 'malla' || l.tipo === 'turno' || ['cumplida', 'parcial'].includes(l.estado) ? (l.pagados?.length ? l.pagados : l.tramos) : l.tramos} />}</td>
                                                <td className="hx-dl"><BadgeEstado estado={l.estado} /></td>
                                                <td className="hx-dl">{textoCumplimiento(l)}</td>
                                                <td className="hx-dl hx-muted">{textoMarcacion(l)}</td>
                                            </tr>
                                        ))}</tbody>
                                    </table>
                                )}
                    </td></tr>
                )}
            </React.Fragment>
        );
    };

    const personasDe = (clave, etiqueta, extra, nivel) => {
        const c = cargas[clave];
        if (!c || (c.cargando && !c.lista.length)) return <tr key={`${clave}-c`}><td colSpan={nCols} style={{ paddingLeft: 56 }}><Esqueleto alto={32} /></td></tr>;
        if (c.error) return <tr key={`${clave}-e`}><td colSpan={nCols}><ErrorBloque error={c.error} onReintentar={() => cargarGrupo(clave, extra)} /></td></tr>;
        const p = c.paginacion;
        return (
            <React.Fragment key={`${clave}-p`}>
                {c.lista.map((f) => filaEmpleado(f, nivel))}
                {p && c.lista.length < p.total && (
                    <tr className="hx-cargar-mas"><td colSpan={nCols}>
                        <button type="button" className="hx-btn hx-btn--enlace" disabled={c.cargando} onClick={() => cargarGrupo(clave, extra, p.page + 1)}>
                            <Plus size={14} strokeWidth={2} /> Cargar más empleados de {etiqueta}</button>
                        <span className="hx-muted"> · {c.lista.length} de {p.total}</span>
                    </td></tr>
                )}
            </React.Fragment>
        );
    };

    const etiquetaGrupo = (g) => {
        if (agrupar === 'campania') return <><span className={`hx-camp ${claseCampania(g.etiqueta)}`}>{g.etiqueta}</span> <span className="hx-muted" style={{ fontWeight: 500, marginLeft: 8 }}>{g.centros} {g.centros === 1 ? 'centro' : 'centros'} de costo</span></>;
        if (agrupar === 'centro') return <><Building2 size={15} strokeWidth={1.9} aria-hidden="true" /> {g.etiqueta}{g.coordinador && <span className="hx-muted" style={{ fontWeight: 500, marginLeft: 10 }}>Coord.: {g.coordinador}</span>}</>;
        if (agrupar === 'jefe') return <>{g.etiqueta}{g.centro_costo && <span className="hx-muted" style={{ fontWeight: 500, marginLeft: 10 }}>{g.centro_costo}</span>}</>;
        if (agrupar === 'dia') return fmtDia(g.clave);
        return g.etiqueta;
    };

    const filaGrupo = (g) => {
        const clave = `g:${g.clave}`;
        const abierto = abiertos.has(clave);
        const extra = { agrupar, grupo: g.clave };
        const abrir = () => (g.subgrupos ? alternar(clave) : abrirGrupo(clave, extra));
        return (
            <React.Fragment key={clave}>
                <tr className="hx-fila-grupo" aria-level={1} aria-expanded={abierto}>
                    <td><div className="hx-nombre">
                        <button type="button" className="hx-chev" onClick={abrir} aria-expanded={abierto} aria-label={`${abierto ? 'Contraer' : 'Expandir'} ${g.etiqueta}`}>
                            {abierto ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{etiquetaGrupo(g)}</span>
                    </div></td>
                    <Celdas t={g.totales} empl={g.empleados} conDinero={conDinero} ocultas={ocultas} />
                </tr>
                {abierto && (g.subgrupos ? g.subgrupos.map((s) => {
                    const sc = `s:${g.clave}:${s.clave}`;
                    const sAbierto = abiertos.has(sc);
                    const sExtra = { agrupar: 'campania', grupo: g.clave, subgrupo: s.clave };
                    return (
                        <React.Fragment key={sc}>
                            <tr className="hx-fila-sub" aria-level={2} aria-expanded={sAbierto}>
                                <td style={{ paddingLeft: 32 }}><div className="hx-nombre">
                                    <button type="button" className="hx-chev" onClick={() => abrirGrupo(sc, sExtra)} aria-expanded={sAbierto} aria-label={`${sAbierto ? 'Contraer' : 'Expandir'} ${s.etiqueta}`}>
                                        {sAbierto ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
                                    <Building2 size={15} strokeWidth={1.9} aria-hidden="true" /> {s.etiqueta}
                                    {s.coordinador && <span className="hx-muted" style={{ fontWeight: 500 }}>Coord.: {s.coordinador}</span>}
                                </div></td>
                                <Celdas t={s.totales} empl={s.empleados} conDinero={conDinero} ocultas={ocultas} />
                            </tr>
                            {sAbierto && personasDe(sc, s.etiqueta, sExtra, 3)}
                        </React.Fragment>
                    );
                }) : personasDe(clave, agrupar === 'dia' ? fmtDia(g.clave) : g.etiqueta, extra, 2))}
            </React.Fragment>
        );
    };

    // ---- tarjetas (tablet) --------------------------------------------------------------------------------------
    const tarjetaEmpleado = (f) => (
        <div key={f.users_company_id} className="hx-tarjeta-emp" role="button" tabIndex={0} onClick={() => onAbrirEmpleado(f)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAbrirEmpleado(f); } }}>
            <div className="hx-fila2"><span className="hx-nombre-t">{f.nombre}</span><b>{fmtNum(f.total_horas)} h{conDinero && !f.sin_salario ? ` · ${fmtPesos(f.total_dinero)}` : ''}</b></div>
            <div className="hx-fila2">
                <span className="hx-tramos">{CLASES.filter((c) => f[c.clase]).map((c) => <span key={c.clase} className={`hx-tramo hx-c-${c.clase}`}><i className="hx-punto" />{c.corto} {fmtNum(f[c.clase])}</span>)}</span>
                <Cumplimiento pct={f.cumplimiento_pct} />
            </div>
        </div>
    );

    // ---- render ---------------------------------------------------------------------------------------------------
    const cabecera = (
        <div className="hx-panel-head" style={{ height: 'auto', minHeight: 52, flexWrap: 'wrap', padding: '8px 16px' }}>
            <h2><ListTree size={17} strokeWidth={2} aria-hidden="true" /> Detalle de horas extra</h2>
            <div className="hx-panel-head-extra" style={{ flexWrap: 'wrap' }}>
                <div className="hx-agrupar">
                    <span id="hx-agrupar-l">Agrupar por</span>
                    <div className="hx-seg" role="radiogroup" aria-labelledby="hx-agrupar-l"
                        onKeyDown={(e) => {
                            const ids = (compacto ? AGRUPAR.filter((a) => ['campania', 'jefe', 'cargo', 'dia'].includes(a.id)) : AGRUPAR).map((a) => a.id);
                            const i = ids.indexOf(agrupar);
                            if (e.key === 'ArrowRight') onAgrupar(ids[(i + 1) % ids.length]);
                            if (e.key === 'ArrowLeft') onAgrupar(ids[(i - 1 + ids.length) % ids.length]);
                        }}>
                        {(compacto ? AGRUPAR.filter((a) => ['campania', 'jefe', 'cargo', 'dia'].includes(a.id)) : AGRUPAR).map((a) => (
                            <button key={a.id} type="button" role="radio" aria-checked={agrupar === a.id} aria-pressed={agrupar === a.id}
                                tabIndex={agrupar === a.id ? 0 : -1} onClick={() => onAgrupar(a.id)}>{a.label}</button>
                        ))}
                    </div>
                </div>
                {!compacto && agrupar !== 'empleado' && (
                    <button type="button" className="hx-btn hx-btn--sm hx-btn--claro" onClick={expandirTodo}>
                        <ChevronsUpDown size={14} strokeWidth={2} /> {abiertos.size ? 'Contraer todo' : 'Expandir'}</button>
                )}
                {!compacto && (
                    <BotonMenu className="hx-btn hx-btn--sm hx-btn--claro" etiqueta="Columnas" contenido={() => (
                        <>
                            {[['clases', 'Horas por clase'], ['cumplimiento', 'Cumplimiento'], ...(conDinero ? [['valor_hora', 'Valor hora'], ['costo', 'Costo total']] : [])].map(([k, t]) => (
                                <label key={k}><input type="checkbox" checked={!ocultas.has(k)}
                                    onChange={() => setOcultas((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })} /> {t}</label>
                            ))}
                        </>
                    )}><Columns size={14} strokeWidth={2} /> Columnas</BotonMenu>
                )}
            </div>
        </div>
    );

    let cuerpo;
    if (error) cuerpo = <ErrorBloque error={error} onReintentar={onReintentar} />;
    else if (!datos) cuerpo = <div className="hx-card-pad" aria-busy="true" style={{ display: 'grid', gap: 10 }}>{[1, 2, 3, 4, 5].map((i) => <Esqueleto key={i} alto={36} />)}</div>;
    else if (datos.total_empleados === 0) cuerpo = null;
    else if (compacto) {
        cuerpo = (
            <div>
                {(datos.grupos || []).map((g) => {
                    const clave = `g:${g.clave}`;
                    const abierto = abiertos.has(clave);
                    const extra = { agrupar, grupo: g.clave };
                    return (
                        <div key={clave} className="hx-tarjeta-grupo">
                            <button type="button" aria-expanded={abierto} onClick={() => abrirGrupo(clave, extra)}>
                                <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>{abierto ? <ChevronDown size={16} /> : <ChevronRight size={16} />}{agrupar === 'dia' ? fmtDia(g.clave) : g.etiqueta}
                                    <span className="hx-muted" style={{ fontWeight: 500 }}>· {g.empleados} empl.</span></span>
                                <span>{fmtNum(g.totales.total_horas)} h{conDinero ? ` · ${fmtPesos(g.totales.total_dinero)}` : ''}</span>
                            </button>
                            {abierto && (() => {
                                const c = cargas[clave];
                                if (!c || (c.cargando && !c.lista.length)) return <div style={{ padding: 12 }}><Esqueleto alto={40} /></div>;
                                if (c.error) return <ErrorBloque error={c.error} onReintentar={() => cargarGrupo(clave, extra)} />;
                                return (
                                    <>
                                        {c.lista.map(tarjetaEmpleado)}
                                        {c.paginacion && c.lista.length < c.paginacion.total && (
                                            <div style={{ padding: '6px 14px' }}><button type="button" className="hx-btn hx-btn--enlace" onClick={() => cargarGrupo(clave, extra, c.paginacion.page + 1)}>
                                                <Plus size={14} /> Cargar más · {c.lista.length} de {c.paginacion.total}</button></div>
                                        )}
                                    </>
                                );
                            })()}
                        </div>
                    );
                })}
                {(datos.empleados || []).map(tarjetaEmpleado)}
                <div className="hx-barra-total"><span>Total del filtro · {datos.total_empleados} empl.</span>
                    <span>{fmtNum(datos.totales.total_horas)} h{conDinero ? ` · ${fmtPesos(datos.totales.total_dinero)}` : ''}</span></div>
            </div>
        );
    } else {
        const tipClase = (c) => <><b>{c.nombre}</b>{textoTarifa(c.clase, tarifa)}{tarifa?.vigente_hasta && <small>Vigente hasta el {fmtDia(tarifa.vigente_hasta)} de {tarifa.vigente_hasta.slice(0, 4)}. El porcentaje llega del servidor y cambia con la ley por fechas.</small>}</>;
        cuerpo = (
            <div className="hx-tabla-wrap">
                <table className="hx-tabla" role="treegrid" aria-label="Detalle de horas extra">
                    <thead>
                        <tr>
                            <th rowSpan={2} scope="col" style={{ verticalAlign: 'bottom' }}>{AGRUPAR.find((a) => a.id === agrupar)?.label}{agrupar === 'campania' ? ' / centro de costo' : ''}{agrupar !== 'empleado' ? ' / empleado' : ''}</th>
                            <th rowSpan={2} scope="col" className="hx-num" style={{ verticalAlign: 'bottom' }}>Empl.</th>
                            {columnasClase > 0 && <th colSpan={columnasClase} scope="colgroup" style={{ textAlign: 'center' }}>
                                <Tip tabIndex={0} contenido={<><b>Horas por clase</b>Solo lo cumplido. Pasa el mouse sobre cada clase para ver su % de pago vigente.</>}>
                                    Horas por clase <Info className="hx-info" aria-hidden="true" /></Tip></th>}
                            <th rowSpan={2} scope="col" className="hx-num" style={{ verticalAlign: 'bottom' }}>Total h</th>
                            {!ocultas.has('cumplimiento') && <th rowSpan={2} scope="col" className="hx-num" style={{ verticalAlign: 'bottom' }}>Cumplimiento</th>}
                            {conDinero && !ocultas.has('valor_hora') && <th rowSpan={2} scope="col" className="hx-num" style={{ verticalAlign: 'bottom' }}>Valor hora</th>}
                            {conDinero && !ocultas.has('costo') && <th rowSpan={2} scope="col" className="hx-num" style={{ verticalAlign: 'bottom' }}>Costo total</th>}
                        </tr>
                        <tr>{columnasClase > 0 && CLASES.map((c) => (
                            <th key={c.clase} scope="col" className="hx-num"><Tip tabIndex={0} contenido={tipClase(c)}>{c.corto}</Tip></th>
                        ))}</tr>
                    </thead>
                    <tbody>
                        {datos.grupos ? datos.grupos.map(filaGrupo) : datos.empleados.map((f) => filaEmpleado(f, 1))}
                    </tbody>
                    <tfoot>
                        <tr className="hx-fila-total"><td>Total del filtro</td><Celdas t={datos.totales} empl={datos.total_empleados} conDinero={conDinero} ocultas={ocultas} /></tr>
                    </tfoot>
                </table>
            </div>
        );
    }

    const p = datos?.paginacion;
    return (
        <section className="hx-card" aria-label="Detalle de horas extra">
            {cabecera}
            {cuerpo}
            {datos && p && datos.total_empleados > 0 && (
                <div className="hx-pie">
                    <span>{datos.grupos
                        ? <>Mostrando <b>{datos.grupos.length}</b> de <b>{p.total}</b> grupos · <b>{datos.total_empleados}</b> empleados · los totales son de todo el filtro</>
                        : <>Mostrando <b>{(p.page - 1) * p.por_pagina + 1}–{(p.page - 1) * p.por_pagina + datos.empleados.length}</b> de <b>{p.total}</b> empleados · los totales son de todo el filtro</>}</span>
                    {p.paginas > 1 && (
                        <nav className="hx-pag" aria-label="Páginas">
                            <button type="button" onClick={() => onPagina(p.page - 1)} disabled={p.page <= 1} aria-label="Página anterior"><ChevronLeft size={15} /></button>
                            {Array.from({ length: p.paginas }, (_, i) => i + 1).filter((n) => n === 1 || n === p.paginas || Math.abs(n - p.page) <= 2).map((n, i, arr) => (
                                <React.Fragment key={n}>
                                    {i > 0 && n - arr[i - 1] > 1 && <span>…</span>}
                                    <button type="button" aria-current={n === p.page ? 'page' : undefined} onClick={() => onPagina(n)}>{n}</button>
                                </React.Fragment>
                            ))}
                            <button type="button" onClick={() => onPagina(p.page + 1)} disabled={p.page >= p.paginas} aria-label="Página siguiente"><ChevronRight size={15} /></button>
                            <span style={{ marginLeft: 8 }}>{p.por_pagina} por página</span>
                        </nav>
                    )}
                </div>
            )}
        </section>
    );
};

export default TablaHx;
