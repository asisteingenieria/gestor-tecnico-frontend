import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
    FileText, Download, Eye, Users, Clock, CheckCircle2, CalendarClock, Hourglass, Banknote, SlidersHorizontal, X, FilterX,
    Link2, Plus, FileSpreadsheet, Search, Inbox, BarChart3, Check, SearchX
} from 'lucide-react';
import '../../styles/asiste-ui/horas-extra.css';
import { useAuth } from '../../context/AuthContext';
import { vistaHorasExtraService, cambioTurnoService } from '../../services/api';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { escucharAsistencia } from '../../utils/socketAsistencia';
import HorasExtra, { ModalSolicitud } from '../asistencia/HorasExtra';
import HorasExtraExcelModal from '../asistencia/HorasExtraExcelModal';
import SelectorVistaEquipo from '../asistencia/SelectorVistaEquipo';
import { CLASES, ESTADO, ESTADOS_HE, ESTADOS_DOM, ESTADOS_TURNO, TIPOS_HX, fmtNum, fmtPesos, fmtPct, fmtDia, nombrePeriodo, periodoActual, errorDe } from './formatoHx';
import { MultiSelect, BotonMenu, ErrorBloque, Esqueleto } from './piezasHx';
import GraficosHx from './GraficosHx';
import TablaHx from './TablaHx';
import PanelEmpleadoHx, { ContenidoEmpleado } from './PanelEmpleadoHx';

// Vista de horas extra (backend asistencia.md §170): una sola vista para financiera, Workforce, director, jefe,
// coordinador y empleado. El servidor decide el alcance y si hay dinero; aquí no se suma ni se calcula nada de pago.
// Los filtros viven en el enlace (query string).

const FILTROS = ['periodo', 'desde', 'hasta', 'campanias', 'centros', 'cargos', 'jefe', 'estados', 'clases', 'tipo', 'q', 'costo_min', 'costo_max', 'sin_salario'];
const lista = (v) => (v ? v.split(',').filter(Boolean) : []);

function useAncho() {
    const [ancho, setAncho] = useState(window.innerWidth);
    useEffect(() => {
        const r = () => setAncho(window.innerWidth);
        window.addEventListener('resize', r);
        return () => window.removeEventListener('resize', r);
    }, []);
    return ancho;
}

const Kpi = ({ tipo, icono, valor, label, detalle }) => (
    <div className={`hx-kpi hx-kpi--${tipo}`}>
        {React.createElement(icono, { size: 22, strokeWidth: 2, 'aria-hidden': 'true' })}
        <span className="hx-kpi-v">{valor}</span>
        <span className="hx-kpi-l">{label}</span>
        {detalle && <span className="hx-kpi-d">{detalle}</span>}
    </div>
);

const VistaHorasExtra = ({ tabInicial = 'resumen', vistaEquipo = false }) => {
    const { user, isDirectorOperaciones } = useAuth();
    const [sp, setSp] = useSearchParams();
    const ancho = useAncho();
    const compacto = ancho < 1000;

    const f = useMemo(() => Object.fromEntries(FILTROS.map((k) => [k, sp.get(k) || ''])), [sp]);
    const periodo = f.periodo || periodoActual();
    const agrupar = sp.get('agrupar') || 'campania';
    const page = Number(sp.get('page')) || 1;
    const tab = sp.get('vista') || tabInicial;

    // Cambiar filtros: vuelve a la página 1. Un valor vacío se quita del enlace.
    const poner = useCallback((cambios, { conservarPagina = false } = {}) => {
        setSp((prev) => {
            const n = new URLSearchParams(prev);
            for (const [k, v] of Object.entries(cambios)) {
                const val = Array.isArray(v) ? v.join(',') : v;
                if (val === '' || val == null) n.delete(k); else n.set(k, String(val));
            }
            if (!conservarPagina) n.delete('page');
            return n;
        }, { replace: true });
    }, [setSp]);

    // Búsqueda con espera: no pide al servidor por cada tecla.
    const [q, setQ] = useState(f.q);
    useEffect(() => setQ(f.q), [f.q]);
    useEffect(() => {
        if (q === f.q) return undefined;
        const t = setTimeout(() => poner({ q: q.trim() }), 350);
        return () => clearTimeout(t);
    }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

    const params = useMemo(() => {
        const p = { periodo };
        for (const k of FILTROS) if (k !== 'periodo' && f[k]) p[k] = f[k];
        return p;
    }, [f, periodo]);
    const claveParams = JSON.stringify(params);

    // ---- carga por bloques, cancelando la anterior --------------------------------------------------------------
    const [resumen, setResumen] = useState(null);
    const [errResumen, setErrResumen] = useState(null);
    const [tabla, setTabla] = useState(null);
    const [errTabla, setErrTabla] = useState(null);
    const [recarga, setRecarga] = useState(0);
    const ctlRes = useRef(null);
    const ctlTab = useRef(null);

    const cargarResumen = useCallback(() => {
        ctlRes.current?.abort();
        const ctl = new AbortController();
        ctlRes.current = ctl;
        setErrResumen(null);
        vistaHorasExtraService.getResumen(params, { signal: ctl.signal })
            .then(({ data }) => setResumen(data))
            .catch((e) => { if (e.name !== 'CanceledError') setErrResumen(errorDe(e)); });
    }, [claveParams]); // eslint-disable-line react-hooks/exhaustive-deps

    const cargarTabla = useCallback(() => {
        ctlTab.current?.abort();
        const ctl = new AbortController();
        ctlTab.current = ctl;
        setErrTabla(null);
        setTabla(null);
        vistaHorasExtraService.getGrupos({ ...params, agrupar, page, por_pagina: agrupar === 'empleado' ? 50 : 50 }, { signal: ctl.signal })
            .then(({ data }) => setTabla(data))
            .catch((e) => { if (e.name !== 'CanceledError') setErrTabla(errorDe(e)); });
    }, [claveParams, agrupar, page]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => { if (tab === 'resumen') cargarResumen(); }, [cargarResumen, recarga, tab]);
    useEffect(() => { if (tab === 'resumen') cargarTabla(); }, [cargarTabla, recarga, tab]);
    useEffect(() => () => { ctlRes.current?.abort(); ctlTab.current?.abort(); }, []);
    useEffect(() => escucharAsistencia('asistencia:notificacion', () => setRecarga((n) => n + 1)), []);

    // Jefe: ¿lo que pide nace aprobado? (§94, §113.2)
    const [autoaprobada, setAutoaprobada] = useState(false);
    useEffect(() => {
        if (!isDirectorOperaciones) return;
        cambioTurnoService.getPermisos().then(({ data }) => setAutoaprobada(Boolean(data.horas_extra_autoaprobadas))).catch(() => {});
    }, [isDirectorOperaciones]);

    const [panel, setPanel] = useState(null);
    const [modal, setModal] = useState(null);
    const [aviso, setAviso] = useState(null);
    const [descargando, setDescargando] = useState(false);

    const alcance = resumen?.alcance;
    const conDinero = Boolean(alcance?.con_dinero);
    const propio = alcance?.tipo === 'propio';
    const opciones = resumen?.opciones || { campanias: [], centros: [], cargos: [], jefes: [] };
    const estadosSel = lista(f.estados);

    const descargar = async () => {
        setDescargando(true);
        setAviso(null);
        try {
            guardarRespuesta(await vistaHorasExtraService.exportar(params), `horas_extra_${periodo}.xlsx`);
        } catch (e) {
            setAviso({ error: true, texto: await mensajeDeErrorBlob(e) });
        } finally {
            setDescargando(false);
        }
    };

    const clicEstado = (e, ev) => {
        if (!e) return poner({ estados: '' });
        if (ev.ctrlKey || ev.metaKey) {
            const s = new Set(estadosSel);
            if (s.has(e)) s.delete(e); else s.add(e);
            return poner({ estados: [...s] });
        }
        return poner({ estados: estadosSel.length === 1 && estadosSel[0] === e ? '' : e });
    };

    // ---- filtros activos como chips ---------------------------------------------------------------------------
    const nombreDe = (arr, id) => arr.find((o) => String(o.id) === String(id))?.nombre || id;
    const activos = [
        { k: 'periodo', label: 'Periodo', valor: nombrePeriodo(periodo), fijo: !f.periodo },
        f.desde || f.hasta ? { k: ['desde', 'hasta'], label: 'Días', valor: f.desde === f.hasta ? fmtDia(f.desde) : `${f.desde ? fmtDia(f.desde) : 'inicio'} – ${f.hasta ? fmtDia(f.hasta) : 'fin'}` } : null,
        ...lista(f.campanias).map((id) => ({ k: 'campanias', id, label: 'Campaña', valor: nombreDe(opciones.campanias, id) })),
        ...lista(f.centros).map((id) => ({ k: 'centros', id, label: 'Centro', valor: nombreDe(opciones.centros, id) })),
        ...lista(f.cargos).map((id) => ({ k: 'cargos', id, label: 'Cargo', valor: nombreDe(opciones.cargos, id) })),
        f.jefe ? { k: 'jefe', label: 'Jefe', valor: nombreDe(opciones.jefes, f.jefe) } : null,
        ...estadosSel.map((id) => ({ k: 'estados', id, label: 'Estado', valor: ESTADO[id]?.label || id })),
        ...lista(f.clases).map((id) => ({ k: 'clases', id, label: 'Clase', valor: CLASES.find((c) => c.clase === id)?.corto || id })),
        f.tipo && f.tipo !== 'todas' ? { k: 'tipo', label: 'Tipo', valor: (TIPOS_HX.find(([v]) => v === f.tipo) || [])[1] || f.tipo } : null,
        f.q ? { k: 'q', label: 'Buscar', valor: f.q } : null,
        f.costo_min || f.costo_max ? { k: ['costo_min', 'costo_max'], label: 'Costo', valor: `${f.costo_min ? fmtPesos(f.costo_min) : '0'} – ${f.costo_max ? fmtPesos(f.costo_max) : 'sin tope'}` } : null,
        f.sin_salario ? { k: 'sin_salario', label: 'Solo', valor: 'sin salario registrado' } : null
    ].filter(Boolean);
    const quitar = (a) => {
        if (Array.isArray(a.k)) return poner(Object.fromEntries(a.k.map((k) => [k, ''])));
        if (a.id !== undefined) return poner({ [a.k]: lista(f[a.k]).filter((x) => x !== a.id) });
        return poner({ [a.k]: '' });
    };
    const limpiar = () => setSp((prev) => {
        const n = new URLSearchParams();
        for (const k of ['agrupar', 'vista']) if (prev.get(k)) n.set(k, prev.get(k));
        return n;
    }, { replace: true });
    const nFiltros = activos.filter((a) => !a.fijo).length;

    const centrosVisibles = lista(f.campanias).length
        ? opciones.centros.filter((c) => lista(f.campanias).includes(String(c.idcampania)))
        : opciones.centros;
    const [mesA, mesM] = periodo.split('-').map(Number);
    const finMes = `${periodo}-${String(new Date(Date.UTC(mesA, mesM, 0)).getUTCDate()).padStart(2, '0')}`;

    // ---- piezas ------------------------------------------------------------------------------------------------
    const encabezado = (
        <header className="hx-head">
            <div className="hx-head-tit">
                <FileText size={50} strokeWidth={1.6} aria-hidden="true" style={{ color: 'var(--hx-ink)' }} />
                <div>
                    <h1>Horas extra</h1>
                    <p>{nombrePeriodo(periodo)}{resumen && periodo === resumen.hoy.slice(0, 7) ? ` · hasta hoy ${Number(resumen.hoy.slice(8))} de ${nombrePeriodo(periodo).split(' ')[0].toLowerCase()}` : ''} · solo se paga lo cumplido</p>
                </div>
            </div>
            <div className="hx-head-acc">
                {vistaEquipo && <SelectorVistaEquipo />}
                {alcance && <span className="hx-pill hx-pill--alcance"><Users size={14} strokeWidth={2} aria-hidden="true" /> Alcance: {alcance.etiqueta}</span>}
                {alcance?.solo_consulta && <span className="hx-pill"><Eye size={14} strokeWidth={2} aria-hidden="true" /> Solo consulta</span>}
                {isDirectorOperaciones && !vistaEquipo && tab === 'resumen' && (
                    <>
                        <button type="button" className="hx-btn" onClick={() => setModal('excel')}><FileSpreadsheet size={15} strokeWidth={2} /> Subir Excel</button>
                        <button type="button" className="hx-btn" onClick={() => setModal('form')}><Plus size={15} strokeWidth={2} /> Solicitar horas extra</button>
                    </>
                )}
                {tab === 'resumen' && (
                    <button type="button" className="hx-btn hx-btn--primario" onClick={descargar} disabled={descargando}>
                        <Download size={15} strokeWidth={2} /> {descargando ? 'Descargando…' : 'Descargar Excel'}</button>
                )}
            </div>
        </header>
    );

    const pestañas = isDirectorOperaciones && !vistaEquipo && (
        <div className="hx-tabs" role="tablist" aria-label="Horas extra">
            {[['resumen', 'Resumen', BarChart3], ['solicitudes', 'Por aprobar y mi equipo', Inbox]].map(([id, t, icono]) => (
                <button key={id} type="button" role="tab" className="hx-tab" aria-selected={tab === id}
                    onClick={() => poner({ vista: id === tabInicial ? '' : id }, { conservarPagina: true })}>
                    {React.createElement(icono, { size: 16, strokeWidth: 1.9, 'aria-hidden': 'true' })} {t}
                    {id === 'solicitudes' && resumen?.kpis.por_aprobar > 0 && <span className="hx-tab-n">{resumen.kpis.por_aprobar}</span>}
                </button>
            ))}
        </div>
    );

    const mosaicos = errResumen ? <div className="hx-card"><ErrorBloque error={errResumen} onReintentar={cargarResumen} /></div>
        : !resumen ? <div className="hx-kpis" aria-busy="true">{[1, 2, 3, 4, 5].map((i) => <Esqueleto key={i} alto={104} style={{ borderRadius: 12 }} />)}</div>
            : (
                <div className="hx-kpis">
                    <Kpi tipo="horas" icono={Clock} valor={`${fmtNum(resumen.kpis.horas)} h`} label="Horas totales" detalle="solo lo cumplido" />
                    {!propio && <Kpi tipo="empleados" icono={Users} valor={fmtNum(resumen.kpis.empleados, 0)} label="Empleados" detalle="con horas en el periodo" />}
                    <Kpi tipo="cumplimiento" icono={CheckCircle2} valor={fmtPct(resumen.kpis.cumplimiento_pct)} label="Cumplimiento"
                        detalle={`${fmtNum(resumen.kpis.cumplidas_horas)} h de ${fmtNum(resumen.kpis.aprobadas_horas)} h aprobadas`} />
                    <Kpi tipo="por-cumplir" icono={CalendarClock} valor={fmtNum(resumen.kpis.por_cumplir, 0)} label="Por cumplir" detalle="aprobadas, aún no ocurren" />
                    <Kpi tipo="aprobar" icono={Hourglass} valor={fmtNum(resumen.kpis.por_aprobar, 0)} label="Por aprobar"
                        detalle={resumen.kpis.por_aprobar ? 'esperan al director' : 'nada pendiente por ahora'} />
                    {conDinero && (
                        <Kpi tipo="costo" icono={Banknote} valor={fmtPesos(resumen.kpis.costo_total)} label="Costo total"
                            detalle={resumen.kpis.variacion_pct == null ? 'sin datos del mes anterior'
                                : `${resumen.kpis.variacion_pct >= 0 ? '▲' : '▼'} ${fmtNum(Math.abs(resumen.kpis.variacion_pct), 1)} % ${resumen.kpis.variacion_pct >= 0 ? 'más' : 'menos'} que el mes anterior`} />
                    )}
                </div>
            );

    const chipEstado = (e) => {
        const n = resumen?.por_estado?.[e]?.cantidad ?? 0;
        return (
            <button key={e} type="button" className={`hx-chip ${n ? '' : 'is-cero'}`} aria-pressed={estadosSel.includes(e)}
                onClick={(ev) => clicEstado(e, ev)} title="Ctrl + clic para elegir varios">
                {ESTADO[e].label} <b>{fmtNum(n, 0)}</b>
            </button>
        );
    };
    const franjaEstados = (
        <div className="hx-card hx-card-pad hx-estados" role="group" aria-label="Filtrar por estado">
            <span className="hx-estados-l">Estado</span>
            <button type="button" className="hx-chip" aria-pressed={estadosSel.length === 0} onClick={(ev) => clicEstado(null, ev)}>
                Todas <b>{fmtNum(Object.values(resumen?.por_estado || {}).reduce((a, x) => a + x.cantidad, 0), 0)}</b></button>
            {ESTADOS_HE.map(chipEstado)}
            {!(f.tipo === 'solicitadas') && <>
                <span className="hx-estados-sep" aria-hidden="true" />
                <span className="hx-estados-l">Domingos y festivos de malla</span>
                {ESTADOS_DOM.map(chipEstado)}
            </>}
            {!(f.tipo === 'solicitadas' || f.tipo === 'malla') && <>
                <span className="hx-estados-sep" aria-hidden="true" />
                <span className="hx-estados-l">Turno nocturno</span>
                {ESTADOS_TURNO.map(chipEstado)}
            </>}
        </div>
    );

    const campoPeriodo = (
        <label className="hx-campo"><span>Periodo</span>
            <input type="month" className="hx-control" value={periodo} max={periodoActual().slice(0, 4) + '-12'}
                onChange={(e) => e.target.value && poner({ periodo: e.target.value === periodoActual() ? '' : e.target.value, desde: '', hasta: '' })} />
        </label>
    );

    const filtros = (
        <div className="hx-card hx-card-pad">
            <div className="hx-filtros">
                {campoPeriodo}
                {!propio && <>
                    {alcance?.tipo !== 'equipo_centro' && (
                        <MultiSelect id="hx-f-camp" etiqueta="Campaña" todas="Todas" opciones={opciones.campanias} valor={lista(f.campanias)}
                            onChange={(v) => poner({ campanias: v, centros: lista(f.centros).filter((c) => !v.length || opciones.centros.some((x) => String(x.id) === c && v.includes(String(x.idcampania)))) })} />
                    )}
                    <MultiSelect id="hx-f-centro" etiqueta="Centro de costo" opciones={centrosVisibles} valor={lista(f.centros)} onChange={(v) => poner({ centros: v })} />
                    <MultiSelect id="hx-f-cargo" etiqueta="Cargo" opciones={opciones.cargos} valor={lista(f.cargos)} onChange={(v) => poner({ cargos: v })} />
                    <MultiSelect id="hx-f-jefe" etiqueta="Jefe" unico valor={f.jefe ? [f.jefe] : []} onChange={(v) => poner({ jefe: v[0] || '' })}
                        opciones={opciones.jefes.map((j) => ({ ...j, detalle: j.roles.map((r) => ({ coordinador: 'coord.', jefe_area: 'jefe área', director: 'director' }[r])).join(' · ') }))} />
                </>}
                <MultiSelect id="hx-f-estado" etiqueta="Estado" todas="Todos" buscar={false} valor={estadosSel} onChange={(v) => poner({ estados: v })}
                    opciones={[...ESTADOS_HE, ...ESTADOS_DOM, ...ESTADOS_TURNO].map((e) => ({ id: e, nombre: ESTADO[e].label, detalle: resumen?.por_estado?.[e]?.cantidad ?? '' }))} />
                {!propio && <>
                    <MultiSelect id="hx-f-clase" etiqueta="Clase de hora" todas="Todas (RN, HED…)" buscar={false} valor={lista(f.clases)} onChange={(v) => poner({ clases: v })}
                        opciones={CLASES.map((c) => ({ id: c.clase, nombre: `${c.corto} · ${c.nombre}` }))} />
                    <div className="hx-campo" style={{ gridColumn: 'span 3' }}><span id="hx-f-tipo">Tipo</span>
                        <div className="hx-seg" role="group" aria-labelledby="hx-f-tipo">
                            {TIPOS_HX.map(([v, t]) => (
                                <button key={v} type="button" aria-pressed={(f.tipo || 'todas') === v} onClick={() => poner({ tipo: v === 'todas' ? '' : v })}>{t}</button>
                            ))}
                        </div>
                    </div>
                    <label className="hx-campo hx-campo--ancho"><span>Buscar</span>
                        <span className="hx-control" style={{ cursor: 'text' }}>
                            <Search size={15} strokeWidth={1.9} aria-hidden="true" style={{ flex: 'none' }} />
                            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o cédula…" aria-label="Buscar por nombre o cédula"
                                style={{ border: 0, outline: 'none', background: 'transparent', color: 'inherit', font: 'inherit', flex: 1, minWidth: 0 }} />
                        </span>
                    </label>
                </>}
                <div className="hx-campo"><span>&nbsp;</span>
                    <BotonMenu className="hx-btn" etiqueta="Más filtros" contenido={() => (
                        <div style={{ display: 'grid', gap: 10, padding: 6, minWidth: 260 }}>
                            <label className="hx-campo"><span>Desde</span><input type="date" className="hx-control" min={`${periodo}-01`} max={finMes} value={f.desde} onChange={(e) => poner({ desde: e.target.value })} /></label>
                            <label className="hx-campo"><span>Hasta</span><input type="date" className="hx-control" min={f.desde || `${periodo}-01`} max={finMes} value={f.hasta} onChange={(e) => poner({ hasta: e.target.value })} /></label>
                            {conDinero && <>
                                <label className="hx-campo"><span>Costo desde ($)</span><input type="number" min="0" className="hx-control" defaultValue={f.costo_min} onBlur={(e) => poner({ costo_min: e.target.value })} /></label>
                                <label className="hx-campo"><span>Costo hasta ($)</span><input type="number" min="0" className="hx-control" defaultValue={f.costo_max} onBlur={(e) => poner({ costo_max: e.target.value })} /></label>
                                <label><input type="checkbox" checked={Boolean(f.sin_salario)} onChange={(e) => poner({ sin_salario: e.target.checked ? '1' : '' })} /> Solo sin salario registrado</label>
                            </>}
                        </div>
                    )}><SlidersHorizontal size={15} strokeWidth={2} /> Más filtros{nFiltros ? ` (${nFiltros})` : ''}</BotonMenu>
                </div>
            </div>
            <div className="hx-activos" aria-label="Filtros activos">
                <span className="hx-estados-l">Filtros activos</span>
                {activos.map((a) => (
                    <span key={`${a.k}-${a.id ?? ''}`} className="hx-activo">{a.label} <b>{a.valor}</b>
                        {!a.fijo && <button type="button" onClick={() => quitar(a)} aria-label={`Quitar ${a.label} ${a.valor}`}><X size={13} strokeWidth={2.2} /></button>}
                    </span>
                ))}
                {nFiltros > 0 && <button type="button" className="hx-btn hx-btn--enlace" onClick={limpiar}><FilterX size={14} strokeWidth={2} /> Limpiar todo</button>}
                <span className="hx-enlace-nota"><Link2 size={13} strokeWidth={2} aria-hidden="true" /> Los filtros viven en el enlace: puedes compartirlo</span>
            </div>
        </div>
    );

    const vacio = tabla && tabla.total_empleados === 0 && (
        <div className="hx-card">
            <div className="hx-vacio">
                <SearchX size={40} strokeWidth={1.5} aria-hidden="true" />
                <h3>No hay horas extra con estos filtros</h3>
                {nFiltros > 0 ? <>
                    <p>Lo causan:</p>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                        {activos.filter((a) => !a.fijo).map((a) => <span key={`${a.k}-${a.id ?? ''}`} className="hx-activo" style={{ paddingRight: 12 }}>{a.label} <b>{a.valor}</b></span>)}
                    </div>
                    <button type="button" className="hx-btn" onClick={limpiar}><FilterX size={15} /> Limpiar filtros</button>
                </> : <p>En {nombrePeriodo(periodo).toLowerCase()} no hay horas extra ni domingos o festivos de malla{isDirectorOperaciones ? '. Puedes solicitarlas con "Solicitar horas extra".' : '.'}</p>}
            </div>
        </div>
    );

    const cargando = (!resumen && !errResumen) || (!tabla && !errTabla);

    return (
        <div className="ai-content hx">
            {encabezado}
            {pestañas}
            {aviso && <div className={`hx-aviso ${aviso.error ? 'hx-aviso--error' : ''}`} role="status" aria-live="polite" style={{ marginBottom: 12 }}>
                {aviso.error ? <X size={16} /> : <Check size={16} />}<span>{aviso.texto}</span></div>}

            {tab === 'solicitudes' && isDirectorOperaciones && !vistaEquipo ? (
                <HorasExtra incrustada />
            ) : (
                <>
                    <p className="hx-sr" aria-live="polite">{cargando ? 'Cargando por bloques. Los filtros siguen activos.' : ''}</p>
                    {mosaicos}
                    {!propio && franjaEstados}
                    {propio ? <div className="hx-card hx-card-pad"><div className="hx-filtros">{campoPeriodo}</div></div> : filtros}
                    {propio && user?.users_company_id ? (
                        <div className="hx-card"><ContenidoEmpleado id={user.users_company_id} params={{ periodo }} /></div>
                    ) : (!alcance || !propio) && (
                        <>
                            {!vacio && <GraficosHx resumen={resumen} error={errResumen} onReintentar={cargarResumen}
                                diaActivo={f.desde && f.desde === f.hasta ? f.desde : null}
                                onDia={(d) => poner(f.desde === d && f.hasta === d ? { desde: '', hasta: '' } : { desde: d, hasta: d })} />}
                            {vacio || (
                                <TablaHx key={`${claveParams}-${agrupar}-${page}`} datos={tabla} error={errTabla} onReintentar={cargarTabla} params={params}
                                    agrupar={agrupar} onAgrupar={(a) => poner({ agrupar: a === 'campania' ? '' : a })} conDinero={conDinero}
                                    tarifa={resumen?.tarifa} onAbrirEmpleado={setPanel} compacto={compacto}
                                    onPagina={(n) => poner({ page: n > 1 ? n : '' }, { conservarPagina: true })} />
                            )}
                        </>
                    )}
                </>
            )}

            {panel && <PanelEmpleadoHx fila={panel} params={{ periodo, desde: f.desde || undefined, hasta: f.hasta || undefined }} onCerrar={() => setPanel(null)} />}
            {modal === 'form' && (
                <ModalSolicitud autoaprobada={autoaprobada} onCerrar={() => setModal(null)}
                    onEnviada={(data) => { setModal(null); setAviso({ texto: data?.autoaprobada ? 'Horas extra registradas y aprobadas.' : 'Solicitud enviada. Te llegará un aviso cuando la responda tu director.' }); setRecarga((n) => n + 1); }} />
            )}
            {modal === 'excel' && (
                <HorasExtraExcelModal onClose={() => setModal(null)}
                    onEnviada={(data) => { setModal(null); setAviso({ texto: `Se enviaron ${data?.enviadas ?? 0} horas extra de ${data?.personas ?? 0} personas.` }); setRecarga((n) => n + 1); }} />
            )}
        </div>
    );
};

export default VistaHorasExtra;
