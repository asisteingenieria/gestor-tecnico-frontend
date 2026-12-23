import React, { useEffect, useMemo, useState } from 'react';
import { redMaestraService } from '../../services/api';
import Pagination from '../Pagination';
import RedMaestraDrawer from './RedMaestraDrawer';
import IngresosRedMaestra from './IngresosRedMaestra';
import RetirosRedMaestra from './RetirosRedMaestra';
import FechasJefesRedMaestra from './FechasJefesRedMaestra';
import BajasRedMaestra from './BajasRedMaestra';
import AccionRM from './AccionRM';
import CargueRedMaestraModal from './CargueRedMaestraModal';
import { plano, GESTION_RM_AYUDA } from './redMaestraUtils';
import { Network, Search, Download, Upload, RefreshCw, UserCheck, UserX, HelpCircle, Clock, Headphones, Eye, AlertTriangle } from 'lucide-react';

/**
 * Red Maestra (RM) de Claro — solo el admin del Gestor (backend: claude/modulo recursoshumanos.md §52).
 * DOCUMENTO, CÉDULA, NOMBRE, CAMPAÑA y USUARIO SSFF vienen de la ficha de RRHH (solo lectura aquí);
 * el resto lo ingresa el admin en el panel de cada empleado o con el cargue de la plantilla en Excel.
 * Desde §74.4 la pantalla no tiene "Listas" ni el cargue de la plantilla RM (pedido del usuario); el único cargue es el
 * Excel de bajas, en la pestaña Bajas.
 * Desde §74.2 la pestaña Red Maestra trae solo agentes con datos de la RM; los que no tienen nada van en Nuevos ingresos.
 * Desde §73 la tabla muestra las columnas principales de la plantilla RM, con los valores como los trajo la RM
 * (quien no se ha cargado, con los de RRHH), sin scroll horizontal. Lo demás de la plantilla (sede, novedades,
 * cargo RM, fecha y observación) y lo de RRHH (centro de costo, cargo, usuario SSFF, estado) se ve con el ojo.
 */

// Valor de la plantilla RM tal cual; si la persona nunca se cargó, el de RRHH.
// CEDULA, NOMBRE COMPLETO, CAMPAÑA y ESTADO AGENTE vienen de RRHH (§73.4); lo de la RM, solo si RRHH no lo tiene.
const campaniaRM = (r) => r.campania || r.campania_rm;
const estadoAgenteDe = (r) => r.estado_agente || r.estado_agente_rm;
const ESTADOS_AGENTE = { ACTIVO: 'Activos', RETIRADO: 'Retirados' };

// Orden de la RM (§73.6), más reciente primero: el retirado por la última modificación de su retiro (o su registro),
// el activo por cuándo RRHH registró la ficha. Misma regla que utils/redMaestra.instanteOrden del backend.
const fechaOrden = (r) => (r.estado_agente === 'RETIRADO'
    ? { v: r.retiro_modificado_en || r.retiro_registrado_en || r.registrado_en, retiro: true }
    : { v: r.registrado_en, retiro: false });
const instanteOrden = (r) => { const t = new Date(fechaOrden(r).v || NaN).getTime(); return Number.isNaN(t) ? null : t; };
const diaBogota = (v) => (v ? new Date(v).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
const textoFechaOrden = (r) => {
    const { v, retiro } = fechaOrden(r);
    if (!v) return '';
    if (!retiro) return `Registrado ${diaBogota(v)}`;
    const reg = diaBogota(r.retiro_registrado_en), mod = diaBogota(r.retiro_modificado_en);
    return mod && mod !== reg ? `Retiro registrado ${reg} · modificado ${mod}` : `Retiro registrado ${reg || diaBogota(v)}`;
};
// Fecha como la muestra la plantilla en Excel: dd/mm/aaaa.
const fechaPlantilla = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

const PAGE_SIZES = [25, 50, 100];
const SIN_ESTADO = '__sin__';

const PESTANAS = { RM: 'rm', INGRESOS: 'ingresos', RETIROS: 'retiros', BAJAS: 'bajas', FECHAS_JEFES: 'fechas_jefes' };


function badgeEstadoRM(valor) {
    if (!valor) return { clase: 'ai-badge--neutral', texto: 'Sin estado' };
    const v = plano(valor);
    if (v.startsWith('inactivo')) return { clase: 'ai-badge--danger', texto: valor };
    if (v.startsWith('activo')) return { clase: 'ai-badge--success', texto: valor };
    return { clase: 'ai-badge--info', texto: valor };
}

function badgeRequerimiento(valor) {
    if (!valor) return null;
    const v = plano(valor);
    if (v.startsWith('finaliz')) return 'ai-badge--success';
    if (v.includes('rechaz') || v.includes('anulad')) return 'ai-badge--danger';
    return 'ai-badge--warning';
}

const esPendiente = (r) => r.req_numero && !plano(r.req_estado).startsWith('finaliz');

async function descargarBlob(respuesta, nombrePorDefecto) {
    const disposicion = respuesta.headers?.['content-disposition'] || '';
    const nombre = disposicion.match(/filename="?([^"]+)"?/)?.[1] || nombrePorDefecto;
    const url = URL.createObjectURL(respuesta.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    a.click();
    URL.revokeObjectURL(url);
}

const RedMaestra = () => {
    const [registros, setRegistros] = useState([]);
    const [opciones, setOpciones] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refrescando, setRefrescando] = useState(false);
    const [error, setError] = useState('');
    const [descargando, setDescargando] = useState(false);

    const [busqueda, setBusqueda] = useState('');
    const [fCampania, setFCampania] = useState('');
    const [fEstadoRM, setFEstadoRM] = useState('');
    const [fEstadoAgente, setFEstadoAgente] = useState('ACTIVO'); // por defecto solo activos (§73.4)
    const [fPendientes, setFPendientes] = useState(false);
    const [pestana, setPestana] = useState(PESTANAS.RM);
    // Retiros de agentes del mes en curso y nuevos ingresos que todavía no tienen acción en la RM (§74).
    const [retirosPendientes, setRetirosPendientes] = useState(null);
    const [ingresosPendientes, setIngresosPendientes] = useState(null);
    // Fechas de retiro en la RM que pusieron los jefes desde su portal (§65).
    const [fechasDeJefes, setFechasDeJefes] = useState(null);
    // Sube con cada recarga para que las pestañas de ingresos y retiros vuelvan a pedir sus datos.
    const [version, setVersion] = useState(0);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);

    const [abierto, setAbierto] = useState(null); // users_company_id del panel
    const [mostrarCargue, setMostrarCargue] = useState(false); // actualización masiva con la plantilla RM (§74.7)

    const cargar = async ({ silencioso = false } = {}) => {
        try {
            silencioso ? setRefrescando(true) : setLoading(true);
            const [lista, ops, retiros, ingresos] = await Promise.all([
                redMaestraService.listar(), redMaestraService.getOpciones(), redMaestraService.retiros(), redMaestraService.ingresos()
            ]);
            setRegistros(lista.data.data || []);
            setOpciones(ops.data.data || []);
            // La alerta es por retiros de AGENTES de Claro del mes en curso sin acción en la RM (§74); los de meses
            // anteriores se ven en Bajas.
            // Desde §74.8: los retiros sin finalizar de cualquier mes, como la pestaña Retiros.
            setRetirosPendientes((retiros.data.data || []).filter((r) => !r.finalizado && r.accion_rm === 'falta' && r.tipo_personal === 'agente').length);
            setIngresosPendientes((ingresos.data.data || []).filter((r) => r.accion_rm === 'falta').length);
            setFechasDeJefes((retiros.data.data || []).filter((r) => r.registrado_por_jefe).length);
            setVersion((v) => v + 1);
            setError('');
        } catch (err) {
            console.error('Error al cargar la Red Maestra:', err);
            setError(err.response?.data?.message || 'No se pudo cargar la Red Maestra');
        } finally {
            setLoading(false);
            setRefrescando(false);
        }
    };

    useEffect(() => { cargar(); }, []);
    useEffect(() => { setPage(1); }, [busqueda, fCampania, fEstadoRM, fEstadoAgente, fPendientes, pageSize]);

    // Agentes vigentes de Claro en RRHH (por el cargo del contrato): el único total de arriba (§73.9).
    const agentesVigentes = useMemo(
        () => registros.filter((r) => r.es_claro_vigente && r.tipo_personal === 'agente').length,
        [registros]
    );

    // La tabla, sus indicadores y la descarga son solo quienes están en la Red Maestra (la plantilla de Claro),
    // y solo AGENTES (cargo de agente/asesor en RRHH) de cualquier campaña de Claro (§73.7).
    const enRM = useMemo(() => registros.filter((r) => r.en_rm && r.tipo_personal === 'agente'), [registros]);

    const campanias = useMemo(
        () => [...new Set(enRM.map(campaniaRM).filter(Boolean))].sort(),
        [enRM]
    );
    const estadosRM = useMemo(
        () => opciones.filter((o) => o.campo === 'estado_rm').map((o) => o.valor),
        [opciones]
    );

    const filtrados = useMemo(() => {
        const q = plano(busqueda.trim());
        return enRM.filter((r) => {
            if (q && ![r.nombre, r.nombre_rm, r.cedula, r.cedula_rm, r.usuario_ssff, r.req_numero, r.centro_costo, campaniaRM(r)]
                .some((v) => plano(v).includes(q))) return false;
            if (fCampania && campaniaRM(r) !== fCampania) return false;
            if (fEstadoRM === SIN_ESTADO ? r.estado_rm : (fEstadoRM && r.estado_rm !== fEstadoRM)) return false;
            if (fEstadoAgente && estadoAgenteDe(r) !== fEstadoAgente) return false;
            if (fPendientes && !esPendiente(r)) return false;
            return true;
        }).sort((a, b) => {
            const ta = instanteOrden(a), tb = instanteOrden(b);
            if (ta !== tb) return (tb ?? -Infinity) - (ta ?? -Infinity);
            return String(a.nombre || '').localeCompare(String(b.nombre || ''));
        });
    }, [enRM, busqueda, fCampania, fEstadoRM, fEstadoAgente, fPendientes]);

    const totalPages = Math.max(1, Math.ceil(filtrados.length / pageSize));
    const paginaSegura = Math.min(page, totalPages);
    const visibles = filtrados.slice((paginaSegura - 1) * pageSize, paginaSegura * pageSize);

    // Los indicadores siguen el filtro de estado agente (por defecto, solo activos).
    const kpis = useMemo(() => {
        const base = enRM.filter((r) => !fEstadoAgente || estadoAgenteDe(r) === fEstadoAgente);
        return {
            total: base.length,
            activos: base.filter((r) => plano(r.estado_rm).startsWith('activo')).length,
            inactivos: base.filter((r) => plano(r.estado_rm).startsWith('inactivo')).length,
            sinEstado: base.filter((r) => !r.estado_rm).length,
            pendientes: base.filter(esPendiente).length
        };
    }, [enRM, fEstadoAgente]);

    const hayFiltros = busqueda || fCampania || fEstadoRM || fEstadoAgente !== 'ACTIVO' || fPendientes;
    const limpiarFiltros = () => { setBusqueda(''); setFCampania(''); setFEstadoRM(''); setFEstadoAgente('ACTIVO'); setFPendientes(false); };

    const descargar = async () => {
        try {
            setDescargando(true);
            // Baja solo el estado agente elegido (Activos / Retirados); con "Todos", los dos.
            const sufijo = fEstadoAgente ? `_${ESTADOS_AGENTE[fEstadoAgente].toLowerCase()}` : '';
            await descargarBlob(await redMaestraService.exportar(fEstadoAgente ? { estado_agente: fEstadoAgente } : {}), `red_maestra${sufijo}.xlsx`);
        } catch (err) {
            console.error('Error al descargar la Red Maestra:', err);
            setError('No se pudo descargar el Excel de la Red Maestra');
        } finally {
            setDescargando(false);
        }
    };

    // El panel devuelve la ficha actualizada: se refleja en la fila sin recargar toda la lista.
    const alGuardar = () => cargar({ silencioso: true });

    return (
        <div className="ai-scope">
            <div className="ai-content">
                <div className="ai-page-head">
                    <div>
                        <h1 className="ai-page-title">Red Maestra · Claro</h1>
                        <p className="ai-page-sub">Estado de cada agente de Claro en la Red Maestra y sus requerimientos</p>
                    </div>
                    <div className="ai-row">
                        <button onClick={() => cargar({ silencioso: true })} className="ai-btn ai-btn--secondary" disabled={refrescando} title="Actualizar la lista">
                            <RefreshCw size={16} strokeWidth={1.75} className={refrescando ? 'animate-spin' : ''} />
                        </button>
                        <button onClick={() => setMostrarCargue(true)} className="ai-btn ai-btn--secondary"
                            title="Actualiza la Red Maestra con la plantilla RM. El Excel de bajas se carga en la pestaña Bajas">
                            <Upload size={16} strokeWidth={1.75} /> Actualizar desde Excel
                        </button>
                        <button onClick={descargar} className="ai-btn ai-btn--primary" disabled={descargando}>
                            <Download size={16} strokeWidth={1.75} /> {descargando ? 'Descargando…' : `Descargar Excel${fEstadoAgente ? ` (${ESTADOS_AGENTE[fEstadoAgente]})` : ''}`}
                        </button>
                    </div>
                </div>

                {/* La Red Maestra es solo de agentes: arriba solo los agentes vigentes de Claro, por el cargo del contrato (§73.7, §73.9). */}
                <div className="ai-kpi-strip" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                    <div>
                        <span className="ai-kpi-icon"><Headphones size={18} strokeWidth={1.75} /></span>
                        <div><p className="ai-kpi-label">Agentes vigentes de Claro</p><p className="ai-kpi-value ai-num">{agentesVigentes}</p></div>
                    </div>
                </div>

                <div className="ai-tabs" role="tablist" style={{ borderBottom: '1px solid var(--border)' }}>
                    <button type="button" role="tab" className={`ai-tab${pestana === PESTANAS.RM ? ' is-active' : ''}`} onClick={() => setPestana(PESTANAS.RM)}>
                        Red Maestra <span className="ai-count">{enRM.length}</span>
                    </button>
                    <button type="button" role="tab" className={`ai-tab${pestana === PESTANAS.INGRESOS ? ' is-active' : ''}`} onClick={() => setPestana(PESTANAS.INGRESOS)}>
                        Nuevos ingresos {ingresosPendientes > 0 && <span className="ai-count is-alert" title="Agentes vigentes sin acción de ingreso en la Red Maestra">{ingresosPendientes}</span>}
                    </button>
                    <button type="button" role="tab" className={`ai-tab${pestana === PESTANAS.RETIROS ? ' is-active' : ''}`} onClick={() => setPestana(PESTANAS.RETIROS)}>
                        Retiros {retirosPendientes > 0 && <span className="ai-count is-alert" title="Retiros sin acción en la Red Maestra">{retirosPendientes}</span>}
                    </button>
                    <button type="button" role="tab" className={`ai-tab${pestana === PESTANAS.BAJAS ? ' is-active' : ''}`} onClick={() => setPestana(PESTANAS.BAJAS)}>
                        Bajas
                    </button>
                    <button type="button" role="tab" className={`ai-tab${pestana === PESTANAS.FECHAS_JEFES ? ' is-active' : ''}`} onClick={() => setPestana(PESTANAS.FECHAS_JEFES)}>
                        Fechas de jefes {fechasDeJefes > 0 && <span className="ai-count" title="Fechas de retiro en la Red Maestra registradas por los jefes">{fechasDeJefes}</span>}
                    </button>
                </div>

                {pestana === PESTANAS.INGRESOS && <IngresosRedMaestra onAbrir={setAbierto} version={version} />}
                {pestana === PESTANAS.FECHAS_JEFES && <FechasJefesRedMaestra onAbrir={setAbierto} version={version} />}
                {pestana === PESTANAS.RETIROS && <RetirosRedMaestra onAbrir={setAbierto} version={version} onCambio={() => cargar({ silencioso: true })} />}
                {pestana === PESTANAS.BAJAS && <BajasRedMaestra onAbrir={setAbierto} version={version} />}

                {pestana === PESTANAS.RM && (<>
                <div className="ai-kpi-strip" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
                    <div>
                        <span className="ai-kpi-icon"><Network size={18} strokeWidth={1.75} /></span>
                        <div><p className="ai-kpi-label">Agentes en la RM</p><p className="ai-kpi-value ai-num">{kpis.total}</p></div>
                    </div>
                    <div>
                        <span className="ai-kpi-icon"><UserCheck size={18} strokeWidth={1.75} /></span>
                        <div><p className="ai-kpi-label">Activo RM</p><p className="ai-kpi-value ai-num" style={{ color: 'var(--success)' }}>{kpis.activos}</p></div>
                    </div>
                    <div>
                        <span className="ai-kpi-icon"><UserX size={18} strokeWidth={1.75} /></span>
                        <div><p className="ai-kpi-label">Inactivo RM</p><p className="ai-kpi-value ai-num" style={{ color: 'var(--danger)' }}>{kpis.inactivos}</p></div>
                    </div>
                    <div>
                        <span className="ai-kpi-icon"><HelpCircle size={18} strokeWidth={1.75} /></span>
                        <div><p className="ai-kpi-label">Sin estado RM</p><p className="ai-kpi-value ai-num">{kpis.sinEstado}</p></div>
                    </div>
                    <div>
                        <span className="ai-kpi-icon"><Clock size={18} strokeWidth={1.75} /></span>
                        <div><p className="ai-kpi-label">Requerimientos sin finalizar</p><p className="ai-kpi-value ai-num" style={{ color: 'var(--warning)' }}>{kpis.pendientes}</p></div>
                    </div>
                </div>

                {retirosPendientes > 0 && (
                    <div role="alert" className="ai-row" style={{ gap: 10, padding: '10px 14px', borderRadius: 10, background: 'var(--danger-soft, #fdecec)', color: 'var(--danger)', border: '1px solid var(--danger)' }}>
                        <AlertTriangle size={18} strokeWidth={1.75} />
                        <span style={{ flex: 1, fontSize: 13 }}>
                            {retirosPendientes === 1 ? 'Hay 1 agente de Claro retirado' : `Hay ${retirosPendientes} agentes de Claro retirados`} sin acción en la Red Maestra (sin requerimiento de retiro).
                        </span>
                        <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => setPestana(PESTANAS.RETIROS)}>Ver retiros</button>
                    </div>
                )}
                {ingresosPendientes > 0 && (
                    <div role="alert" className="ai-row" style={{ gap: 10, padding: '10px 14px', borderRadius: 10, background: 'var(--danger-soft, #fdecec)', color: 'var(--danger)', border: '1px solid var(--danger)' }}>
                        <AlertTriangle size={18} strokeWidth={1.75} />
                        <span style={{ flex: 1, fontSize: 13 }}>
                            {ingresosPendientes === 1 ? 'Hay 1 agente vigente' : `Hay ${ingresosPendientes} agentes vigentes`} de Claro sin acción de ingreso en la Red Maestra (sin requerimiento de ingreso ni ACTIVO RM).
                        </span>
                        <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => setPestana(PESTANAS.INGRESOS)}>Ver ingresos</button>
                    </div>
                )}

                {error && (
                    <div className="ai-badge ai-badge--danger" style={{ height: 'auto', padding: '10px 14px' }}>{error}</div>
                )}

                <div className="ai-card">
                    <div className="ai-toolbar" style={{ flexWrap: 'wrap' }}>
                        <div className="ai-search" style={{ flex: 1, minWidth: 220 }}>
                            <Search size={16} strokeWidth={1.75} />
                            <input
                                type="text"
                                placeholder="Buscar por nombre, cédula, usuario SSFF, requerimiento o centro de costo…"
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                                style={{ border: 0, outline: 'none', background: 'transparent', flex: 1, font: 'inherit', color: 'var(--ink)' }}
                            />
                        </div>
                        <select className="ai-input" style={{ width: 'auto' }} value={fCampania} onChange={(e) => setFCampania(e.target.value)} aria-label="Campaña">
                            <option value="">Todas las campañas</option>
                            {campanias.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                        <select className="ai-input" style={{ width: 'auto' }} value={fEstadoRM} onChange={(e) => setFEstadoRM(e.target.value)} aria-label="Estado RM">
                            <option value="">Todo estado RM</option>
                            {estadosRM.map((v) => <option key={v} value={v}>{v}</option>)}
                            <option value={SIN_ESTADO}>Sin estado RM</option>
                        </select>
                        <select className="ai-input" style={{ width: 'auto' }} value={fEstadoAgente} onChange={(e) => setFEstadoAgente(e.target.value)} aria-label="Estado agente">
                            {Object.entries(ESTADOS_AGENTE).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                            <option value="">Activos y retirados</option>
                        </select>
                        <label className="ai-row" style={{ gap: 6, fontSize: 13, color: 'var(--ink-muted)', cursor: 'pointer' }}>
                            <input type="checkbox" checked={fPendientes} onChange={(e) => setFPendientes(e.target.checked)} />
                            Requerimiento sin finalizar
                        </label>
                    </div>

                    {loading ? (
                        <div>
                            {Array.from({ length: 8 }).map((_, i) => (
                                <div key={i} style={{ display: 'flex', gap: 16, padding: '14px 16px', borderTop: '1px solid var(--border)' }}>
                                    <div style={{ flex: 1, height: 12, borderRadius: 6, background: 'var(--surface-200)', maxWidth: 240 }} />
                                    <div style={{ flex: 1, height: 12, borderRadius: 6, background: 'var(--surface-200)', maxWidth: 120 }} />
                                    <div style={{ flex: 1, height: 12, borderRadius: 6, background: 'var(--surface-200)', maxWidth: 90 }} />
                                </div>
                            ))}
                        </div>
                    ) : filtrados.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: '48px 16px' }}>
                            <Network size={40} strokeWidth={1.5} style={{ color: 'var(--ink-subtle)', margin: '0 auto 12px' }} />
                            <p style={{ font: '600 14px var(--font-sans)', color: 'var(--ink)' }}>No hay agentes que coincidan con los filtros</p>
                            {hayFiltros && (
                                <button className="ai-btn ai-btn--ghost ai-btn--sm" style={{ marginTop: 12 }} onClick={limpiarFiltros}>Limpiar filtros</button>
                            )}
                        </div>
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <table className="ai-table ai-table--dense">
                                <thead>
                                    <tr>
                                        <th>CEDULA</th>
                                        <th>NOMBRE COMPLETO</th>
                                        <th>CAMPAÑA</th>
                                        <th>ESTADO AGENTE</th>
                                        <th>ESTADO RM</th>
                                        <th>REQUERIMIENTO</th>
                                        <th>OBSERVACIÓN</th>
                                        <th>ESTADO REQUERIMIENTO</th>
                                        <th aria-label="Ver detalle" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibles.map((r) => {
                                        const est = badgeEstadoRM(r.estado_rm);
                                        const claseReq = badgeRequerimiento(r.req_estado);
                                        const estadoAgente = estadoAgenteDe(r);
                                        const tieneReq = r.req_id != null;
                                        return (
                                            <tr key={r.id}>
                                                <td className="ai-num">{r.cedula || r.cedula_rm}</td>
                                                <td>
                                                    <div className="ai-person-name">{r.nombre || r.nombre_rm}</div>
                                                    {textoFechaOrden(r) && <div className="ai-person-sub">{textoFechaOrden(r)}</div>}
                                                </td>
                                                <td>{campaniaRM(r) || '—'}</td>
                                                <td>
                                                    {estadoAgente
                                                        ? <span className={`ai-badge ${estadoAgente === 'ACTIVO' ? 'ai-badge--success' : 'ai-badge--neutral'}`}>{estadoAgente}</span>
                                                        : '—'}
                                                </td>
                                                <td>
                                                    <span className={`ai-badge ${est.clase}`}><span className="ai-dot" />{est.texto}</span>
                                                    {r.gestion_rm && (
                                                        <div style={{ marginTop: 4 }}><AccionRM accion={r.gestion_rm} titulo={GESTION_RM_AYUDA[r.gestion_rm]} /></div>
                                                    )}
                                                </td>
                                                <td className="ai-num">
                                                    {r.req_numero || (tieneReq ? 'Sin número' : '—')}
                                                    {tieneReq && (
                                                        <div className="ai-person-sub">
                                                            {[fechaPlantilla(r.req_fecha_envio) || r.req_fecha_envio_texto,
                                                                r.total_requerimientos > 1 && `${r.total_requerimientos} en total`].filter(Boolean).join(' · ')}
                                                        </div>
                                                    )}
                                                </td>
                                                <td style={{ maxWidth: 200, whiteSpace: 'normal', fontSize: 12, color: r.req_observacion ? 'var(--ink)' : 'var(--ink-subtle)' }} title={r.req_observacion || ''}>
                                                    {r.req_observacion || '—'}
                                                </td>
                                                <td>{r.req_estado ? <span className={`ai-badge ${claseReq}`}>{r.req_estado}</span> : '—'}</td>
                                                <td>
                                                    <button className="ai-icon-btn" aria-label="Ver toda la información" title="Ver toda la información"
                                                        onClick={() => setAbierto(r.id)}>
                                                        <Eye size={16} strokeWidth={1.75} />
                                                    </button>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {!loading && filtrados.length > 0 && (
                        <Pagination
                            page={paginaSegura}
                            totalPages={totalPages}
                            totalItems={filtrados.length}
                            pageSize={pageSize}
                            onPageChange={setPage}
                            onPageSizeChange={setPageSize}
                            pageSizeOptions={PAGE_SIZES}
                            etiqueta="agentes"
                        />
                    )}
                </div>
                </>)}
            </div>

            {abierto && (
                <RedMaestraDrawer
                    empleadoId={abierto}
                    opciones={opciones}
                    onClose={() => setAbierto(null)}
                    onGuardado={alGuardar}
                />
            )}
            {mostrarCargue && (
                <CargueRedMaestraModal
                    onClose={() => setMostrarCargue(false)}
                    onCargado={alGuardar}
                />
            )}
        </div>
    );
};

export default RedMaestra;
