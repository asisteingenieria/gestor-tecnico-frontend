import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileSpreadsheet, Download, DollarSign, Clock, Users, Building2, ListOrdered, Loader2, Clock3, CalendarClock, CheckCircle2, UserX, XCircle, ListChecks, Sun, CalendarX } from 'lucide-react';
import { financieraService } from '../../services/api';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { CLASES_HORAS, CUMPLIMIENTO, formatearHoras, formatearMinutos, formatearPesos, periodoActual, nombrePeriodo, diaMes } from '../../utils/reporteHorasExtra';
import CumplimientoHorasExtra from '../asistencia/CumplimientoHorasExtra';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, PanelVista, AvatarVista, CargandoVista, VistaVacia, COLOR_SOLICITUD, TONO } from '../ui';

// Reporte de horas extras para financiera (asistencia.md §32). Es el mismo reporte que ve el jefe
// pero de todos los empleados (o de una campaña), con el valor en dinero de cada hora, en vivo a
// medida que se cumplen (§113: una hora extra aprobada cuenta cuando su franja termina y hasta el último registro del
// día; la columna Cumplimiento dice si la persona se quedó). Se muestra el resumen por campaña y el detalle por empleado.
// Workforce (recursoshumanos §65) ve el mismo reporte solo en horas: el servidor no le manda dinero ni
// salario (`con_dinero: false`) y su Excel tampoco los trae.

// Estados de la hora extra para el filtro (§124): pendiente de aprobación y, ya aprobada, programada (la franja no ha
// terminado), cumplida o no cumplida. Las rechazadas también. Las horas: cumplidas = lo cumplido; pendientes y
// rechazadas = lo solicitado; programadas y no cumplidas = lo aprobado (las calcula el servidor).
const ESTADOS = [
    { id: 'pendiente', label: 'Pendientes de aprobación', singular: 'pendiente de aprobación', color: COLOR_SOLICITUD.pendiente, icono: Clock3 },
    { id: 'por_cumplir', label: 'Programadas', singular: 'programada', color: TONO.info, icono: CalendarClock },
    { id: 'cumplida', label: 'Cumplidas', singular: 'cumplida', color: TONO.exito, icono: CheckCircle2 },
    { id: 'no_cumplida', label: 'No cumplidas', singular: 'no cumplida', color: TONO.novedad, icono: UserX },
    { id: 'rechazada', label: 'Rechazadas', singular: 'rechazada', color: COLOR_SOLICITUD.rechazada, icono: XCircle },
    // Domingos de la malla (§126): cumplidos (cumplió o parcial, se pagan: horas pagadas) y no cumplidos (no vino o la
    // jornada quedó sin cerrar: horas programadas).
    { id: 'domingo_cumplido', label: 'Domingos y festivos cumplidos', singular: 'cumplido', domingo: true, color: TONO.exito, icono: Sun },
    { id: 'domingo_no_cumplido', label: 'Domingos y festivos no cumplidos', singular: 'no cumplido', domingo: true, color: TONO.novedad, icono: CalendarX }
];
const ESTADO_POR_ID = Object.fromEntries(ESTADOS.map((e) => [e.id, e]));
const horasDe = (minutos) => formatearHoras((Number(minutos) || 0) / 60);

const ReportesHorasExtra = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    // El reporte es en vivo: por defecto el mes en curso (igual que el del jefe), para ver las
    // horas extra a medida que se aprueban. El selector permite ir a meses anteriores.
    const periodo = searchParams.get('periodo') || periodoActual();
    const campaniaId = searchParams.get('campania') || '';
    // Filtro por estado (§124): sin él, el reporte por empleado con lo que se paga.
    const estado = ESTADO_POR_ID[searchParams.get('estado')] ? searchParams.get('estado') : '';
    const [busqueda, setBusqueda] = useState('');
    const [datos, setDatos] = useState(null);
    const [campanias, setCampanias] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [descargando, setDescargando] = useState(false);

    useEffect(() => {
        financieraService.getCampanias().then(({ data }) => setCampanias(data)).catch(() => setCampanias([]));
    }, []);

    const cargar = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const { data } = await financieraService.getReporteHorasExtra(periodo, campaniaId || undefined, estado || undefined);
            setDatos(data);
        } catch (err) {
            setDatos(null);
            setError(err.response?.data?.message || 'No se pudo cargar el reporte');
        } finally {
            setLoading(false);
        }
    }, [periodo, campaniaId, estado]);

    useEffect(() => { cargar(); }, [cargar]);

    const cambiar = (clave, valor) => {
        const next = new URLSearchParams(searchParams);
        if (valor) next.set(clave, valor); else next.delete(clave);
        setSearchParams(next);
    };

    const filas = datos?.filas ?? [];
    const porEstado = datos?.por_estado;
    const horasExtra = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return (datos?.horas_extra ?? []).filter((h) => !q || (h.nombre || '').toLowerCase().includes(q) || String(h.documento || '').includes(q));
    }, [datos, busqueda]);
    const domingos = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return (datos?.domingos ?? []).filter((d) => !q || (d.nombre || '').toLowerCase().includes(q) || String(d.documento || '').includes(q));
    }, [datos, busqueda]);
    const estadoActual = ESTADO_POR_ID[estado];
    const hayParaDescargar = estado ? (porEstado?.[estado]?.cantidad ?? 0) > 0 : filas.length > 0;
    const totales = datos?.totales;
    // Financiera recibe el dinero; Workforce no (el servidor decide por el rol).
    const conDinero = datos?.con_dinero !== false;

    // El Excel lo arma el servidor con los mismos filtros (mes y campaña).
    const exportar = async () => {
        setDescargando(true);
        try {
            const response = await financieraService.exportarReporteHorasExtra(periodo, campaniaId || undefined, estado || undefined);
            guardarRespuesta(response, `horas_extra_${periodo}${estado ? `_${estado}` : ''}.xlsx`);
        } catch (err) {
            setError(await mensajeDeErrorBlob(err, 'No se pudo descargar el reporte'));
        } finally {
            setDescargando(false);
        }
    };

    return (
        <div className="ai-content">
            <EncabezadoVista
                icono={FileSpreadsheet}
                titulo="Reporte de horas extras"
                subtitulo={estadoActual?.domingo
                    ? `${nombrePeriodo(periodo)} · ${estadoActual.label.toLowerCase()} de la malla, uno por fila con llegada y último registro · el Excel trae solo estos`
                    : estadoActual
                    ? `${nombrePeriodo(periodo)} · horas extra ${estadoActual.label.toLowerCase()}, una por fila · el Excel trae solo estas`
                    : `${nombrePeriodo(periodo)} · ${conDinero ? 'horas y costo en dinero' : 'horas por clase'}, en tiempo real · todas las aprobadas con su cumplimiento: los totales suman solo lo cumplido`}
            >
                <select className="ai-monitor-btn ai-monitor-select" value={campaniaId} onChange={(e) => cambiar('campania', e.target.value)} aria-label="Campaña">
                    <option value="">Todas las campañas</option>
                    {campanias.map((c) => <option key={c.idcampania} value={c.idcampania}>{primeraMayuscula(c.nombre)}</option>)}
                </select>
                <input
                    type="month" className="ai-monitor-btn ai-monitor-mes" value={periodo} max={periodoActual()}
                    onChange={(e) => e.target.value && cambiar('periodo', e.target.value)} aria-label="Mes"
                />
                <button type="button" className="ai-monitor-btn" onClick={exportar} disabled={!hayParaDescargar || descargando}>
                    {descargando ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} strokeWidth={2} />}
                    {descargando ? 'Descargando…' : estadoActual ? `Descargar Excel (${estadoActual.label.toLowerCase()})` : 'Descargar Excel'}
                </button>
            </EncabezadoVista>

            {/* Filtro por estado (§124): cada mosaico deja solo las horas extra de ese estado; "Reporte" vuelve al reporte por empleado. */}
            {porEstado && (
                <Mosaicos>
                    <Mosaico color={TONO.acento} icono={ListChecks} valor={estado ? 'Ver' : `${formatearHoras(datos?.totales?.total_horas)} h`} label="Reporte del mes"
                        detalle={estado ? 'ver el reporte por empleado' : 'por empleado, lo cumplido'}
                        activo={!estado} onClick={() => cambiar('estado', '')} title="Ver el reporte por empleado" />
                    {ESTADOS.map((e) => (
                        <Mosaico key={e.id} color={e.color} icono={e.icono} valor={porEstado[e.id]?.cantidad ?? 0} label={e.label}
                            detalle={porEstado[e.id]?.cantidad ? `${formatearHoras(porEstado[e.id].horas)} h` : null}
                            activo={estado === e.id} onClick={() => cambiar('estado', estado === e.id ? '' : e.id)}
                            title={estado === e.id ? 'Quitar el filtro' : `Ver solo ${e.domingo ? 'los' : 'las'} ${e.label.toLowerCase()}`} />
                    ))}
                </Mosaicos>
            )}

            {loading ? (
                <CargandoVista />
            ) : !datos ? (
                <VistaVacia error>{error}</VistaVacia>
            ) : estadoActual?.domingo ? (
                <>
                    <BarraFiltros>
                        <CampoBusqueda value={busqueda} onChange={setBusqueda} placeholder="Buscar por nombre o cédula..." />
                        <span className="ai-muted" style={{ fontSize: 12 }}>{domingos.length} {domingos.length === 1 ? `día ${estadoActual.singular}` : `días ${estadoActual.label.toLowerCase().replace('domingos y festivos ', '')}`}</span>
                    </BarraFiltros>
                    {domingos.length === 0 ? (
                        <VistaVacia icono={estadoActual.icono}>
                            {busqueda ? 'Nadie con esa búsqueda.' : `No hay ${estadoActual.label.toLowerCase()} en ${nombrePeriodo(periodo).toLowerCase()}${campaniaId ? ' para esta campaña' : ''}.`}
                        </VistaVacia>
                    ) : (
                        <PanelVista icono={estadoActual.icono} titulo={estadoActual.label}>
                            <div className="ai-monitor-tabla-wrap">
                                <table className="ai-monitor-tabla ai-monitor-tabla--simple">
                                    <thead>
                                        <tr>
                                            <th>Empleado</th>
                                            <th>Campaña · Centro de costo</th>
                                            <th>Día</th>
                                            <th>Turno</th>
                                            <th>Llegada</th>
                                            <th>Último registro</th>
                                            <th className="ai-num">Programadas h</th>
                                            <th className="ai-num">Trabajadas h</th>
                                            <th className="ai-num">Pagadas h</th>
                                            <th>Estado</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {domingos.map((d) => {
                                            const e = CUMPLIMIENTO[d.estado];
                                            const pago = [
                                                d.minutos_dominical > 0 && `${formatearMinutos(d.minutos_dominical)} al 90 %`,
                                                d.minutos_extra_dominical > 0 && `${formatearMinutos(d.minutos_extra_dominical)} al 115 %`
                                            ].filter(Boolean).join(' · ');
                                            return (
                                                <tr key={`${d.users_company_id}-${d.fecha}`}>
                                                    <td className="ai-monitor-nombre">
                                                        <span>
                                                            <AvatarVista />
                                                            <span>
                                                                {nombrePropio(d.nombre).toUpperCase()}
                                                                <span className="ai-monitor-sub">CC {d.documento}</span>
                                                            </span>
                                                        </span>
                                                    </td>
                                                    <td className="ai-muted" style={{ fontSize: 12 }}>{[d.campania, d.centro_costo].filter(Boolean).map(primeraMayuscula).join(' · ') || '—'}</td>
                                                    <td className="ai-num">{d.tipo === 'festivo' ? 'Festivo' : 'Dom'} {diaMes(d.fecha)}</td>
                                                    <td className="ai-num">{d.hora_entrada && d.hora_salida ? `${d.hora_entrada}–${d.hora_salida}` : '—'}</td>
                                                    <td className="ai-num">{d.entrada ? d.entrada.slice(0, 5) : '—'}</td>
                                                    <td className="ai-num">{d.ultimo_registro ? d.ultimo_registro.slice(0, 5) : '—'}</td>
                                                    <td className="ai-num">{horasDe(d.minutos_programados)}</td>
                                                    <td className="ai-num">{horasDe(d.minutos_trabajados)}</td>
                                                    <td className="ai-num" style={{ fontWeight: 600 }}>{horasDe(d.minutos_pagados)}</td>
                                                    <td style={{ fontSize: 12 }}>
                                                        {e && <span className={`ai-badge ${e.badge}`} style={{ height: 20, padding: '0 8px', fontSize: 11 }}>{e.label}</span>}
                                                        {pago && <span className="ai-muted"> {pago}</span>}
                                                        {/* §127: por qué no cumplió, si ese día tenía novedad de RRHH */}
                                                        {d.novedad && <span className="ai-muted"> con novedad: {d.novedad}</span>}
                                                        {d.estado === 'abierta' && <span className="ai-muted"> no se paga hasta cerrar la jornada</span>}
                                                        {d.estado === 'no_cumplio' && !d.entrada && !d.novedad && <span className="ai-muted"> sin registros ese día</span>}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </PanelVista>
                    )}
                </>
            ) : estadoActual ? (
                <>
                    <BarraFiltros>
                        <CampoBusqueda value={busqueda} onChange={setBusqueda} placeholder="Buscar por nombre o cédula..." />
                        <span className="ai-muted" style={{ fontSize: 12 }}>{horasExtra.length} hora{horasExtra.length === 1 ? '' : 's'} extra {horasExtra.length === 1 ? estadoActual.singular : estadoActual.label.toLowerCase()}</span>
                    </BarraFiltros>
                    {horasExtra.length === 0 ? (
                        <VistaVacia icono={estadoActual.icono}>
                            {busqueda ? 'Nadie con esa búsqueda.' : `No hay horas extra ${estadoActual.label.toLowerCase()} en ${nombrePeriodo(periodo).toLowerCase()}${campaniaId ? ' para esta campaña' : ''}.`}
                        </VistaVacia>
                    ) : (
                        <PanelVista icono={estadoActual.icono} titulo={estadoActual.label}>
                            <div className="ai-monitor-tabla-wrap">
                                <table className="ai-monitor-tabla ai-monitor-tabla--simple">
                                    <thead>
                                        <tr>
                                            <th>Empleado</th>
                                            <th>Campaña · Centro de costo</th>
                                            <th>Fecha</th>
                                            <th>Franja</th>
                                            <th className="ai-num">Solicitadas h</th>
                                            <th className="ai-num">Aprobadas h</th>
                                            <th className="ai-num">Cumplidas h</th>
                                            <th>Detalle</th>
                                            <th>Motivo</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {horasExtra.map((h, i) => {
                                            const detalle = CUMPLIMIENTO[h.estado_cumplimiento];
                                            return (
                                                <tr key={`${h.users_company_id}-${h.fecha}-${h.hora_inicio}-${i}`}>
                                                    <td className="ai-monitor-nombre">
                                                        <span>
                                                            <AvatarVista />
                                                            <span>
                                                                {nombrePropio(h.nombre).toUpperCase()}
                                                                <span className="ai-monitor-sub">CC {h.documento}</span>
                                                            </span>
                                                        </span>
                                                    </td>
                                                    <td className="ai-muted" style={{ fontSize: 12 }}>{[h.campania, h.centro_costo].filter(Boolean).map(primeraMayuscula).join(' · ') || '—'}</td>
                                                    <td className="ai-num">{diaMes(h.fecha)}</td>
                                                    <td className="ai-num">{h.hora_inicio && h.hora_fin ? `${h.hora_inicio}–${h.hora_fin}` : 'Sin franja'}</td>
                                                    <td className="ai-num">{horasDe(h.minutos_solicitados)}</td>
                                                    <td className="ai-num">{horasDe(h.minutos_aprobados)}</td>
                                                    <td className="ai-num" style={{ fontWeight: 600 }}>{horasDe(h.minutos_cumplidos)}</td>
                                                    <td style={{ fontSize: 12 }}>
                                                        {detalle && <span className={`ai-badge ${detalle.badge}`} style={{ height: 20, padding: '0 8px', fontSize: 11 }}>{detalle.label}</span>}
                                                        {h.novedad && <span className="ai-muted"> con novedad: {h.novedad}</span>}
                                                        {h.ultimo_registro && <span className="ai-muted"> último registro {h.ultimo_registro}</span>}
                                                        {!detalle && !h.ultimo_registro && <span className="ai-muted">—</span>}
                                                    </td>
                                                    <td className="ai-muted" style={{ fontSize: 12, maxWidth: 260, whiteSpace: 'normal' }}>
                                                        {h.motivo || '—'}
                                                        {h.comentario_director && <div>Director: {h.comentario_director}</div>}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </PanelVista>
                    )}
                </>
            ) : (
                <>
                    <Mosaicos>
                        {conDinero && <Mosaico color={TONO.exito} icono={DollarSign} valor={formatearPesos(totales?.total_dinero)} label="Costo total" detalle="horas extra del mes" />}
                        <Mosaico color={TONO.acento} icono={Clock} valor={formatearHoras(totales?.total_horas)} label="Horas" />
                        <Mosaico color={TONO.info} icono={Users} valor={totales?.empleados ?? 0} label="Empleados" />
                    </Mosaicos>

                    {(datos.por_campania?.length ?? 0) > 1 && (
                        <PanelVista icono={Building2} titulo="Por campaña">
                            <table className="ai-monitor-tabla ai-monitor-tabla--simple">
                                <thead>
                                    <tr><th>Campaña</th><th className="ai-num">Empleados</th><th className="ai-num">Horas</th>{conDinero && <th className="ai-num">Costo</th>}</tr>
                                </thead>
                                <tbody>
                                    {datos.por_campania.map((g) => (
                                        <tr key={g.idcampania ?? 'sin'}>
                                            <td style={{ fontWeight: 600 }}>{primeraMayuscula(g.campania)}</td>
                                            <td className="ai-num">{g.totales.empleados}</td>
                                            <td className="ai-num">{formatearHoras(g.totales.total_horas)}</td>
                                            {conDinero && <td className="ai-num" style={{ fontWeight: 600 }}>{formatearPesos(g.totales.total_dinero)}</td>}
                                        </tr>
                                    ))}
                                </tbody>
                                {totales && (
                                    <tfoot>
                                        <tr style={{ fontWeight: 600 }}>
                                            <td>Total</td>
                                            <td className="ai-num">{totales.empleados}</td>
                                            <td className="ai-num">{formatearHoras(totales.total_horas)}</td>
                                            {conDinero && <td className="ai-num">{formatearPesos(totales.total_dinero)}</td>}
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </PanelVista>
                    )}

                    <div className="ai-monitor-detalle-head">
                        <h3><ListOrdered size={18} strokeWidth={2} aria-hidden="true" /> Detalle por empleado</h3>
                    </div>
                    {filas.length === 0 ? (
                        <VistaVacia icono={FileSpreadsheet}>
                            No hay horas extra aprobadas ni domingos o festivos de la malla en {nombrePeriodo(periodo).toLowerCase()}{campaniaId ? ' para esta campaña' : ''}.
                        </VistaVacia>
                    ) : (
                            <div className="ai-monitor-tabla-wrap" style={{ marginBottom: 12 }}>
                                <table className="ai-monitor-tabla ai-monitor-tabla--simple">
                                    <thead>
                                        <tr>
                                            <th>Empleado</th>
                                            <th>Campaña · Cargo</th>
                                            {CLASES_HORAS.map((c) => <th key={c.campo} className="ai-num" title={`${c.label} (horas)`}>{c.corto}</th>)}
                                            <th className="ai-num">Total h</th>
                                            {conDinero && <th className="ai-num">Valor hora</th>}
                                            {conDinero && <th className="ai-num">Costo</th>}
                                            <th>Cumplimiento</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filas.map((f) => (
                                            <tr key={f.users_company_id}>
                                                <td className="ai-monitor-nombre">
                                                    <span>
                                                        <AvatarVista />
                                                        <span>
                                                            {nombrePropio(f.nombre).toUpperCase()}
                                                            <span className="ai-monitor-sub">CC {f.documento}</span>
                                                        </span>
                                                    </span>
                                                </td>
                                                <td className="ai-muted" style={{ fontSize: 12 }}>
                                                    {[f.campania, f.cargo].filter(Boolean).map(primeraMayuscula).join(' · ') || '—'}
                                                </td>
                                                {CLASES_HORAS.map((c) => (
                                                    <td key={c.campo} className="ai-num" title={f[`${c.campo}_dinero`] ? formatearPesos(f[`${c.campo}_dinero`]) : ''}>
                                                        {formatearHoras(f[c.campo])}
                                                    </td>
                                                ))}
                                                <td className="ai-num" style={{ fontWeight: 600 }}>{formatearHoras(f.total_horas)}</td>
                                                {conDinero && <td className="ai-num ai-muted">{f.valor_hora ? formatearPesos(f.valor_hora) : '—'}</td>}
                                                {conDinero && <td className="ai-num" style={{ fontWeight: 600 }}>{formatearPesos(f.total_dinero)}</td>}
                                                <td><CumplimientoHorasExtra cumplimiento={f.cumplimiento} /></td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    {totales && (
                                        <tfoot>
                                            <tr style={{ fontWeight: 600 }}>
                                                <td colSpan={2}>Total</td>
                                                {CLASES_HORAS.map((c) => <td key={c.campo} className="ai-num">{formatearHoras(totales[c.campo])}</td>)}
                                                <td className="ai-num">{formatearHoras(totales.total_horas)}</td>
                                                {conDinero && <td />}
                                                {conDinero && <td className="ai-num">{formatearPesos(totales.total_dinero)}</td>}
                                                <td />
                                            </tr>
                                        </tfoot>
                                    )}
                                </table>
                            </div>
                    )}
                    {conDinero && filas.some((f) => !f.valor_hora) && (
                        <p className="ai-muted" style={{ fontSize: 12, margin: 0 }}>
                            Los empleados sin salario registrado aparecen con costo $0: hay que cargarles el salario en su ficha para que el dinero cuadre.
                        </p>
                    )}
                </>
            )}
        </div>
    );
};

export default ReportesHorasExtra;
