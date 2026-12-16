import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, Clock, CalendarX, Download, Fingerprint, MonitorSmartphone, BarChart3, Search, X, Timer, ClipboardList, CalendarRange, Building2, ChevronRight } from 'lucide-react';
import { EncabezadoVista, Mosaicos, Mosaico, PanelVista, CargandoVista, VistaVacia, TONO } from '../ui';
import { financieraService } from '../../services/api';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import { SelectoresCentroCargo } from '../asistencia/FiltroCentroCargo';
import { useFiltroCentroCargo, SIN_CARGO } from '../../hooks/useFiltroCentroCargo';
import { descargarCsv } from '../../utils/csv';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { useAuth } from '../../context/AuthContext';

// Workforce consulta el mismo histórico desde su menú (recursoshumanos §66).
const useRutaTrazabilidad = () => (useAuth().isWorkforce ? '/workforce/asistencia/trazabilidad' : '/recursos-humanos/trazabilidad');
import { periodoActual, nombrePeriodo } from '../../utils/reporteHorasExtra';
import { escucharCambiosEmpleados } from '../../utils/socketAsistencia';
import { tardeExacto } from '../../utils/llegadaAsistencia';
import { totalesDeEmpleados } from '../../utils/historicoVisual';
import { KpisHistorico, SelectorMes } from '../asistencia/KpisHistorico';
import EstadisticaEmpleadoModal from '../asistencia/EstadisticaEmpleadoModal';
import EstadisticasCentroCosto from '../asistencia/EstadisticasCentroCosto';
import GrillaHistorico from '../asistencia/GrillaHistorico';
import ModalEntradasBiometrico from '../workforce/ModalEntradasBiometrico';

// Reporte de asistencia para financiera/admin (asistencia.md §35-§36): estadísticas comparativas por
// campaña de toda la organización. "Ver detalle" abre una ventana con el detalle completo de la
// campaña (KPIs, calendario diario y tabla por empleado, con buscador y exportación). Absorbe la
// antigua pestaña "Trazabilidad por campaña": cada celda del calendario y cada empleado abren su
// trazabilidad diaria. La campaña abierta vive en la URL (?campania=) para volver a ella.

// "Outbound 7-4 · 07:00–16:00": el turno con el nombre de su plantilla (§46).
function textoTurno(turno) {
    if (!turno) return '';
    const horas = `${String(turno.hora_entrada).slice(0, 5)}–${String(turno.hora_salida).slice(0, 5)}`;
    return turno.plantilla ? `${turno.plantilla} · ${horas}` : horas;
}

// Tipos de novedad de RRHH que tuvo la persona en el mes (para el distintivo y el CSV, §71).
const tiposNovedad = (e) => [...new Set((e.dias || []).filter((d) => d.novedad).map((d) => d.novedad.tipo))];

const hFmt = (min) => `${((Number(min) || 0) / 60).toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`;

// Tendencia de la puntualidad vs el mes anterior (en puntos porcentuales). Subir es bueno (verde).
function Tendencia({ totales, anterior, periodoAnterior }) {
    if (!anterior || anterior.porcentaje_puntualidad == null || totales.porcentaje_puntualidad == null) {
        return <span className="ai-muted" title={anterior ? '' : `Sin datos en ${periodoAnterior}`}>—</span>;
    }
    const delta = totales.porcentaje_puntualidad - anterior.porcentaje_puntualidad;
    const color = delta > 0 ? 'var(--success)' : delta < 0 ? 'var(--danger)' : 'var(--ink-subtle)';
    const flecha = delta > 0 ? '▲' : delta < 0 ? '▼' : '=';
    const titulo = `Mes anterior (${periodoAnterior}): puntualidad ${anterior.porcentaje_puntualidad}% · ausencias ${anterior.ausencias} · extra ${((anterior.minutos_extra || 0) / 60).toFixed(1)} h`;
    return <span style={{ color, fontWeight: 600 }} title={titulo}>{flecha} {delta > 0 ? '+' : ''}{delta} pp</span>;
}

// La misma tendencia en texto, para la línea de detalle del mosaico (que ya tiene su color).
function tendenciaTexto(totales, anterior, periodoAnterior) {
    if (!anterior || anterior.porcentaje_puntualidad == null || totales.porcentaje_puntualidad == null) return `Sin datos de ${periodoAnterior}`;
    const delta = totales.porcentaje_puntualidad - anterior.porcentaje_puntualidad;
    return `${delta > 0 ? '▲ +' : delta < 0 ? '▼ ' : '= '}${delta} pp vs ${periodoAnterior}`;
}

const AsistenciaMensual = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const periodo = searchParams.get('periodo') || periodoActual();
    const campaniaId = searchParams.get('campania') || '';
    const [datos, setDatos] = useState(null);
    const [campanias, setCampanias] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        financieraService.getCampanias().then(({ data }) => setCampanias(data)).catch(() => setCampanias([]));
    }, []);

    // `silencioso`: recarga en vivo (aviso de un cambio de jornada) sin spinner ni borrar la tabla.
    const cargar = useCallback(async (silencioso = false) => {
        if (!silencioso) setLoading(true);
        setError(null);
        try {
            const { data } = await financieraService.getResumenMensual(periodo, campaniaId || undefined);
            setDatos(data);
        } catch (err) {
            // Una recarga en vivo que falla deja la tabla que ya se veía.
            if (silencioso) return;
            setDatos(null);
            setError(err.response?.data?.message || 'No se pudo cargar el resumen');
        } finally {
            setLoading(false);
        }
    }, [periodo, campaniaId]);

    useEffect(() => { cargar(); }, [cargar]);

    // En vivo solo el mes en curso (el único que cambia); la ráfaga de avisos se agrupa en 5 s.
    useEffect(() => {
        if (periodo !== periodoActual()) return undefined;
        return escucharCambiosEmpleados(() => { cargar(true); }, 5000);
    }, [periodo, cargar]);

    const cambiar = (clave, valor) => {
        const next = new URLSearchParams(searchParams);
        if (valor) next.set(clave, valor); else next.delete(clave);
        setSearchParams(next);
    };

    const porCampania = datos?.por_campania ?? [];
    const totales = datos?.totales;
    // El detalle que trae la respuesta solo vale si es de la campaña abierta (mientras recarga, no).
    const campania = datos?.campania && String(datos.campania.idcampania) === campaniaId ? datos.campania : null;
    const filaCampania = porCampania.find((c) => String(c.idcampania) === campaniaId);

    const [descargando, setDescargando] = useState(false);
    // Workforce: entradas y salidas del personal que se mide solo por biométrico (§136).
    const { isWorkforce } = useAuth();
    // null | 'biometrico' (§136) | 'agentes' (§138, conexiones de AsisLock y molinete de los agentes).
    const [modalBiometrico, setModalBiometrico] = useState(null);
    // Excel del servidor: comparativo por campaña, todos los empleados y cada día (de la campaña abierta, o de todas).
    const descargarExcel = async () => {
        setDescargando(true);
        try {
            const respuesta = await financieraService.exportarResumenMensual(periodo, campaniaId || undefined);
            guardarRespuesta(respuesta, `asistencia_${periodo}.xlsx`);
        } catch (err) {
            window.alert(await mensajeDeErrorBlob(err, 'No se pudo descargar el Excel de asistencia'));
        } finally {
            setDescargando(false);
        }
    };

    return (
        <div className="ai-content">
            <EncabezadoVista
                icono={CalendarRange}
                titulo="Reporte de asistencia"
                subtitulo={`${nombrePeriodo(periodo)} · comparativo por campaña; abre una campaña para ver su detalle completo`}
                enVivo={periodo === periodoActual()}
            >
                <select className="ai-monitor-btn ai-monitor-select" value={campaniaId} onChange={(e) => cambiar('campania', e.target.value)} aria-label="Abrir campaña">
                    <option value="">Abrir campaña…</option>
                    {campanias.map((c) => <option key={c.idcampania} value={c.idcampania}>{primeraMayuscula(c.nombre)}</option>)}
                </select>
                <SelectorMes periodo={periodo} maximo={periodoActual()} onChange={(valor) => cambiar('periodo', valor)} />
                <button type="button" className="ai-monitor-btn" onClick={descargarExcel} disabled={descargando || porCampania.length === 0}
                    title={campaniaId ? 'Campaña abierta: resumen, empleados y cada día del mes' : 'Todas las campañas: resumen, empleados y cada día del mes'}>
                    <Download size={15} strokeWidth={2} /> {descargando ? 'Descargando…' : 'Descargar Excel'}
                </button>
                {isWorkforce && (
                    <>
                        <button type="button" className="ai-monitor-btn" onClick={() => setModalBiometrico('biometrico')}
                            title="Hora de entrada y salida del personal que se mide solo por biométrico, por campaña o todas, en un rango de fechas">
                            <Fingerprint size={15} strokeWidth={2} /> Entradas biométrico
                        </button>
                        <button type="button" className="ai-monitor-btn" onClick={() => setModalBiometrico('agentes')}
                            title="Agentes: primer login y último registro de AsisLock, y primera y última marcación del molinete, por día">
                            <MonitorSmartphone size={15} strokeWidth={2} /> Conexiones agentes
                        </button>
                    </>
                )}
            </EncabezadoVista>
            {modalBiometrico && (
                <ModalEntradasBiometrico campanias={campanias} campaniaInicial={campaniaId} tipo={modalBiometrico} onClose={() => setModalBiometrico(null)} />
            )}

            {loading && !datos ? (
                <CargandoVista />
            ) : error ? (
                <VistaVacia error>{error}</VistaVacia>
            ) : !datos ? null : (
                <>
                    <Mosaicos>
                        <Mosaico
                            color={totales.porcentaje_puntualidad == null ? TONO.suave : totales.porcentaje_puntualidad >= 90 ? TONO.exito : totales.porcentaje_puntualidad >= 75 ? TONO.alerta : TONO.peligro}
                            icono={Clock} valor={totales.porcentaje_puntualidad != null ? `${totales.porcentaje_puntualidad}%` : '—'} label="Puntualidad global"
                        />
                        <Mosaico color={TONO.info} icono={Users} valor={totales.empleados} label="Empleados" />
                        <Mosaico color="conectado" icono={BarChart3} valor={totales.dias_trabajados} label="Días trabajados" />
                        <Mosaico color={totales.ausencias > 0 ? 'no_llego' : TONO.suave} icono={CalendarX} valor={totales.ausencias} label="Ausencias" />
                        <Mosaico color="novedad" icono={ClipboardList} valor={totales.dias_novedad || 0} label="Días con novedad" />
                        <Mosaico color={TONO.acento} icono={Timer} valor={hFmt(totales.minutos_extra)} label="Horas extra" />
                    </Mosaicos>

                    <PanelVista icono={Building2} titulo="Comparativo por campaña" extra={<span style={{ fontSize: 12, opacity: 0.85 }}>{porCampania.length} campaña{porCampania.length === 1 ? '' : 's'}</span>}>
                        <div style={{ overflowX: 'auto' }}>
                            <table className="ai-monitor-tabla ai-monitor-tabla--simple">
                                <thead>
                                    <tr>
                                        <th>Campaña</th>
                                        <th className="ai-num">Empleados</th>
                                        <th style={{ minWidth: 160 }}>Puntualidad</th>
                                        <th className="ai-num" title={`Puntualidad vs ${nombrePeriodo(datos.periodo_anterior)}`}>Tendencia</th>
                                        <th className="ai-num">Días trab.</th>
                                        <th className="ai-num">Ausencias</th>
                                        <th className="ai-num" title="Días que no asistieron por una novedad de RRHH (no son ausencias)">Con novedad</th>
                                        <th className="ai-num">Días tarde</th>
                                        <th className="ai-num">H. trabajadas</th>
                                        <th className="ai-num">H. extra</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {porCampania.map((c) => (
                                        <tr
                                            key={c.idcampania ?? 'sin'}
                                            className={c.idcampania != null ? 'is-clicable' : undefined}
                                            onClick={c.idcampania != null ? () => cambiar('campania', String(c.idcampania)) : undefined}
                                        >
                                            <td style={{ fontWeight: 700 }}>{primeraMayuscula(c.campania)}</td>
                                            <td className="ai-num">{c.totales.empleados}</td>
                                            <td><BarraPuntualidad pct={c.totales.porcentaje_puntualidad} /></td>
                                            <td className="ai-num"><Tendencia totales={c.totales} anterior={c.anterior} periodoAnterior={datos.periodo_anterior} /></td>
                                            <td className="ai-num">{c.totales.dias_trabajados}</td>
                                            <td className="ai-num" style={{ color: c.totales.ausencias > 0 ? 'var(--danger)' : 'inherit' }}>{c.totales.ausencias}</td>
                                            <td className="ai-num">{c.totales.dias_novedad > 0 ? <span style={{ color: '#a8338f', fontWeight: 600 }}>{c.totales.dias_novedad}</span> : 0}</td>
                                            <td className="ai-num">{c.totales.dias_tarde}</td>
                                            <td className="ai-num">{hFmt(c.totales.minutos_trabajados)}</td>
                                            <td className="ai-num">{hFmt(c.totales.minutos_extra)}</td>
                                            <td className="ai-num">
                                                {c.idcampania != null && (
                                                    <button type="button" className="ai-monitor-btn" style={{ height: 30 }} onClick={(e) => { e.stopPropagation(); cambiar('campania', String(c.idcampania)); }}>
                                                        Ver detalle <ChevronRight size={14} strokeWidth={2} />
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                {totales && (
                                    <tfoot>
                                        <tr>
                                            <td>Total</td>
                                            <td className="ai-num">{totales.empleados}</td>
                                            <td>{totales.porcentaje_puntualidad != null ? `${totales.porcentaje_puntualidad}%` : '—'}</td>
                                            <td></td>
                                            <td className="ai-num">{totales.dias_trabajados}</td>
                                            <td className="ai-num">{totales.ausencias}</td>
                                            <td className="ai-num">{totales.dias_novedad || 0}</td>
                                            <td className="ai-num">{totales.dias_tarde}</td>
                                            <td className="ai-num">{hFmt(totales.minutos_trabajados)}</td>
                                            <td className="ai-num">{hFmt(totales.minutos_extra)}</td>
                                            <td></td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </div>
                    </PanelVista>
                </>
            )}

            {campaniaId && (
                <DetalleCampaniaModal
                    periodo={periodo}
                    periodoAnterior={datos?.periodo_anterior}
                    nombre={campania?.nombre || filaCampania?.campania || campanias.find((c) => String(c.idcampania) === campaniaId)?.nombre}
                    fila={filaCampania}
                    campania={campania}
                    loading={loading}
                    onClose={() => cambiar('campania', '')}
                />
            )}
        </div>
    );
};

const SIN_EMPLEADOS = [];

// Ventana con el detalle completo de una campaña en el mes.
const DetalleCampaniaModal = ({ periodo, periodoAnterior, nombre, fila, campania, loading, onClose }) => {
    const rutaTrazabilidad = useRutaTrazabilidad();
    const [busqueda, setBusqueda] = useState('');
    // KPI pulsado: resalta esos días en la grilla (§140).
    const [resaltar, setResaltar] = useState(null);
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
    // Persona cuya estadística está abierta (clic en su nombre, §105) y el botón que la abrió (recupera el foco).
    const [abierto, setAbierto] = useState(null);
    const abrirEstadistica = useCallback((e, origen) => setAbierto({ e, origen }), []);
    const cerrarEstadistica = useCallback(() => setAbierto(null), []);

    // Centro de costo (los horarios se definen por centro, §46) y cargo (§85).
    const filtroCC = useFiltroCentroCargo(campania?.empleados ?? SIN_EMPLEADOS);
    // Clic en una celda del mapa de calor (§106.1): ese centro y esa semana abierta en la grilla.
    const [pedidoSemana, setPedidoSemana] = useState(null);
    const { setCentro } = filtroCC;
    const irASemana = useCallback((centro, lunes) => {
        setCentro(centro);
        setPedidoSemana({ periodo, lunes, t: Date.now() });
    }, [periodo, setCentro]);

    useEffect(() => {
        const cerrarConEscape = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', cerrarConEscape);
        return () => window.removeEventListener('keydown', cerrarConEscape);
    }, [onClose]);

    const empleados = useMemo(() => {
        const lista = filtroCC.filtrados;
        const q = busqueda.trim().toLowerCase();
        if (!q) return lista;
        return lista.filter((e) => (e.nombre || '').toLowerCase().includes(q) || String(e.documento || '').includes(q));
    }, [filtroCC.filtrados, busqueda]);

    const t = fila?.totales;
    // KPIs sobre las personas filtradas (§106), como en el histórico de los jefes.
    const totalesFiltrados = useMemo(() => totalesDeEmpleados(empleados), [empleados]);
    // Para las estadísticas por centro de costo: búsqueda y cargo aplicados, pero no el centro (un clic en uno lo elige).
    const sinFiltroCentro = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return (campania?.empleados ?? SIN_EMPLEADOS).filter((e) => (!filtroCC.cargo || (e.cargo || SIN_CARGO) === filtroCC.cargo)
            && (!q || (e.nombre || '').toLowerCase().includes(q) || String(e.documento || '').includes(q)));
    }, [campania, filtroCC.cargo, busqueda]);

    const exportarEmpleados = () => {
        descargarCsv(
            `asistencia_${(nombre || 'campania').replace(/\s+/g, '_').toLowerCase()}_${periodo}.csv`,
            ['Empleado', 'Cédula', 'Cargo', 'Centro de costo', 'Turno', 'Días trab.', 'Ausencias', 'Días con novedad', 'Novedades', 'Días tarde', 'Tiempo tarde', 'Puntualidad %',
                'H. trabajadas', 'H. extra', 'Baño', 'Break', 'Almuerzo', 'Capacitación'],
            (campania?.empleados ?? []).map((e) => [
                nombrePropio(e.nombre), e.documento, primeraMayuscula(e.cargo || ''), e.centro_costo || '', textoTurno(e.turno),
                e.dias_trabajados, e.ausencias, e.dias_novedad || 0, tiposNovedad(e).join(' / '),
                e.dias_tarde, e.minutos_tarde > 0 ? tardeExacto(e.segundos_tarde, e.minutos_tarde) : '', e.porcentaje_puntualidad ?? '', hFmt(e.minutos_trabajados), hFmt(e.minutos_extra),
                hFmt(e.minutos_bano), hFmt(e.minutos_break), hFmt(e.minutos_almuerzo), hFmt(e.minutos_capacitacion)
            ])
        );
    };

    // Turno de cada día por persona, para el texto de cada cuadro.
    const turnosDe = useMemo(() => new Map((campania?.empleados ?? SIN_EMPLEADOS).map((e) => [
        e.users_company_id, Object.fromEntries((e.turnos || []).map((t) => [String(t.fecha).slice(0, 10), t]))
    ])), [campania]);
    // El personal de la grilla agrupado por centro de costo (§105.1), cada grupo desplegable.
    const gruposCentro = useMemo(() => {
        const mapa = new Map();
        for (const e of empleados) {
            const centro = e.centro_costo || 'Sin centro de costo';
            if (!mapa.has(centro)) mapa.set(centro, []);
            mapa.get(centro).push(e);
        }
        return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([nombre, lista]) => ({ nombre, empleados: lista }));
    }, [empleados]);

    return (
        <div className="ai-overlay ai-scope" onClick={onClose}>
            <div className="ai-modal" style={{ maxWidth: 'min(1700px, 97vw)' }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={`Detalle de ${nombre || 'la campaña'}`}>
                <div className="ai-modal-head">
                    <span className="ai-modal-icon"><BarChart3 size={20} strokeWidth={1.75} /></span>
                    <div>
                        <h2 className="ai-modal-title">{primeraMayuscula(nombre || 'Campaña')}</h2>
                        <p className="ai-modal-sub">
                            {nombrePeriodo(periodo)}
                            {campania && ` · ${campania.empleados.length} empleado${campania.empleados.length === 1 ? '' : 's'}`}
                            {t && ` · puntualidad ${tendenciaTexto(t, fila.anterior, periodoAnterior)}`}
                        </p>
                    </div>
                    <button type="button" className="ai-icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                </div>

                <div className="ai-modal-body" style={{ maxHeight: '75vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {loading || !campania ? (
                        <CargandoVista />
                    ) : (
                        <>
                            <KpisHistorico t={totalesFiltrados} enCurso={periodo === periodoActual()} resaltar={resaltar} onResaltar={setResaltar} />

                            <div className="hist-filtros" style={{ justifyContent: 'space-between' }}>
                                <div className="ai-row" style={{ gap: 12, flex: 1, flexWrap: 'wrap' }}>
                                    <div className="ai-input" style={{ maxWidth: 320, flex: 1 }}>
                                        <Search size={16} strokeWidth={1.75} className="ai-ic" />
                                        <input
                                            type="text" placeholder="Buscar por nombre o cédula" value={busqueda} autoFocus
                                            onChange={(e) => setBusqueda(e.target.value)}
                                            style={{ border: 0, outline: 'none', flex: 1, background: 'transparent', color: 'var(--ink)', font: 'inherit' }}
                                        />
                                    </div>
                                    <SelectoresCentroCargo filtro={filtroCC} className="ai-input" style={{ maxWidth: 260 }} />
                                </div>
                                <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={exportarEmpleados} disabled={campania.empleados.length === 0}>
                                    <Download size={14} strokeWidth={1.75} /> Exportar empleados
                                </button>
                            </div>

                            {/* Misma grilla que el histórico de los jefes (§105.1): semanas desplegables y personal por centro de costo. */}
                            <GrillaHistorico
                                periodo={periodo} hoy={hoy} grupos={gruposCentro} titulo="Calendario diario"
                                subtitulo={(e) => (e.cargo ? primeraMayuscula(e.cargo) : '')}
                                onNombre={abrirEstadistica} pedido={pedidoSemana} resaltar={resaltar} onResaltar={setResaltar}
                                hrefDia={(e, fecha) => `${rutaTrazabilidad}/${e.users_company_id}?fecha=${fecha}`}
                                tituloExtra={(e, fecha) => {
                                    const turno = turnosDe.get(e.users_company_id)?.[fecha];
                                    return turno ? ` · turno ${turno.es_libre ? 'libre' : turno.es_descanso ? 'descanso' : textoTurno(turno)}` : ' · sin horario';
                                }}
                            />

                            {sinFiltroCentro.length > 0 && (
                                <EstadisticasCentroCosto
                                    empleados={sinFiltroCentro} periodo={periodo} hoy={hoy}
                                    activo={filtroCC.centro} onElegir={filtroCC.setCentro} onIrASemana={irASemana}
                                />
                            )}

                            {abierto && (
                                <EstadisticaEmpleadoModal
                                    empleado={abierto.e} origen={abierto.origen} periodo={periodo} hoy={hoy} onClose={cerrarEstadistica}
                                    hrefDia={(fecha) => `${rutaTrazabilidad}/${abierto.e.users_company_id}?fecha=${fecha}`}
                                />
                            )}
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

const BarraPuntualidad = ({ pct }) => (
    <div className="ai-row" style={{ gap: 8 }}>
        <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'var(--surface-0)', overflow: 'hidden', minWidth: 80 }}>
            <div style={{ width: `${pct ?? 0}%`, height: '100%', background: pct >= 90 ? 'var(--success)' : pct >= 75 ? '#f59e0b' : 'var(--danger)' }} />
        </div>
        <span style={{ fontSize: 12, width: 34, textAlign: 'right' }}>{pct != null ? `${pct}%` : '—'}</span>
    </div>
);

export default AsistenciaMensual;
