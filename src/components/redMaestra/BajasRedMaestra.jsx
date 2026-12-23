import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { redMaestraService } from '../../services/api';
import Pagination from '../Pagination';
import AccionRM from './AccionRM';
import CargueBajasModal from './CargueBajasModal';
import { ACCIONES_RM, GESTION_RM_AYUDA, fechaDMA, plano } from './redMaestraUtils';
import { Archive, Loader2, Search, Upload, Eye, AlertTriangle, CheckCircle2, Clock, Database, UserCog, Ban } from 'lucide-react';

/**
 * Bajas de la Red Maestra (§74): el histórico de bajas de meses anteriores, al día según el último Excel de bajas
 * ("BAJAS PLANTILLA RM ASISTE") tal cual, con la acción en la RM de cada fila (hecha, en trámite, falta), más los
 * retiros de Claro de meses anteriores que el Excel todavía no trae. Los retiros del mes en curso van en Retiros.
 * Desde §74.8 solo llegan aquí los retiros con el requerimiento de retiro FINALIZADA (y los que no se gestionan); los
 * demás, de cualquier mes, siguen en Retiros con sus filas del Excel.
 */

const PAGE_SIZES = [25, 50, 100];
const ORIGEN = { EXCEL: 'excel', GESTOR: 'gestor' };

const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-CO', {
    timeZone: 'America/Bogota', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
}) : '');

// Primero lo que falta, luego lo que está en trámite y al final lo hecho; dentro de cada grupo, lo más reciente.
const ordenar = (a, b) => {
    const oa = ACCIONES_RM[a.accion_rm]?.orden ?? 9, ob = ACCIONES_RM[b.accion_rm]?.orden ?? 9;
    if (oa !== ob) return oa - ob;
    if (a.origen !== b.origen) return a.origen === ORIGEN.GESTOR ? -1 : 1;
    return String(b.fecha_envio || '').localeCompare(String(a.fecha_envio || ''));
};

const Kpi = ({ icono, etiqueta, valor, color, activo, onClick }) => (
    <button type="button" onClick={onClick} aria-pressed={activo}
        style={{ all: 'unset', cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px', borderRadius: 12,
            border: `1px solid ${activo ? 'var(--primary)' : 'var(--border)'}`, background: activo ? 'var(--surface-100, transparent)' : 'transparent' }}>
        <span className="ai-kpi-icon">{icono}</span>
        <div><p className="ai-kpi-label">{etiqueta}</p><p className="ai-kpi-value ai-num" style={{ color }}>{valor}</p></div>
    </button>
);

const BajasRedMaestra = ({ onAbrir, version }) => {
    const [datos, setDatos] = useState({ cargue: null, filas: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busqueda, setBusqueda] = useState('');
    const [fAccion, setFAccion] = useState('');
    const [fOrigen, setFOrigen] = useState('');
    const [fCampania, setFCampania] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZES[0]);
    const [mostrarCargue, setMostrarCargue] = useState(false);

    const cargar = useCallback(async () => {
        try {
            setLoading(true);
            const { data } = await redMaestraService.bajas();
            setDatos(data.data || { cargue: null, filas: [] });
            setError('');
        } catch (err) {
            setError(err.response?.data?.message
                || (err.response?.status === 404 ? 'El servidor todavía no tiene la pestaña Bajas: falta desplegar el backend nuevo (§74) y correr la migración 119.' : 'No se pudieron cargar las bajas'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { cargar(); }, [cargar, version]);
    useEffect(() => { setPage(1); }, [busqueda, fAccion, fOrigen, fCampania, pageSize]);

    const campanias = useMemo(() => [...new Set(datos.filas.map((f) => f.campania).filter(Boolean))].sort(), [datos.filas]);
    const kpis = useMemo(() => ({
        total: datos.filas.length,
        falta: datos.filas.filter((f) => f.accion_rm === 'falta').length,
        en_tramite: datos.filas.filter((f) => f.accion_rm === 'en_tramite').length,
        hecha: datos.filas.filter((f) => f.accion_rm === 'hecha').length,
        historico: datos.filas.filter((f) => f.accion_rm === 'historico').length,
        especialista: datos.filas.filter((f) => f.accion_rm === 'especialista').length,
        no_gestionable: datos.filas.filter((f) => f.accion_rm === 'no_gestionable').length,
        gestor: datos.filas.filter((f) => f.origen === ORIGEN.GESTOR).length
    }), [datos.filas]);

    const filtradas = useMemo(() => {
        const q = plano(busqueda.trim());
        return datos.filas.filter((f) => (!fAccion || f.accion_rm === fAccion)
            && (!fOrigen || f.origen === fOrigen)
            && (!fCampania || f.campania === fCampania)
            && (!q || [f.cedula, f.nombre, f.campania, f.requerimiento, f.novedades, f.estado_rm].some((v) => plano(v).includes(q))))
            .sort(ordenar);
    }, [datos.filas, busqueda, fAccion, fOrigen, fCampania]);

    const totalPages = Math.max(1, Math.ceil(filtradas.length / pageSize));
    const paginaSegura = Math.min(page, totalPages);
    const visibles = filtradas.slice((paginaSegura - 1) * pageSize, paginaSegura * pageSize);
    const alternar = (setter, actual, valor) => setter(actual === valor ? '' : valor);
    const { cargue } = datos;

    return (
        <>
            <div className="ai-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <p className="ai-help" style={{ margin: 0 }}>
                    {cargue
                        ? <>Al día según el Excel <strong>{cargue.archivo || 'de bajas'}</strong>, cargado el {fechaHora(cargue.cargado_en)}{cargue.cargado_por ? ` por ${cargue.cargado_por}` : ''} ({cargue.filas} filas).</>
                        : 'Todavía no se ha cargado el Excel de bajas.'}
                    {' '}La FECHA DE ENVIO del Excel es la fecha de retiro en la Red Maestra. Los retiros que todavía no tienen el requerimiento de retiro FINALIZADA siguen en la pestaña Retiros y pasan aquí al finalizarse.
                </p>
                <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setMostrarCargue(true)}>
                    <Upload size={16} strokeWidth={1.75} /> Cargar Excel de bajas
                </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                <Kpi icono={<Archive size={18} strokeWidth={1.75} />} etiqueta="Bajas" valor={kpis.total}
                    activo={!fAccion && !fOrigen} onClick={() => { setFAccion(''); setFOrigen(''); }} />
                <Kpi icono={<AlertTriangle size={18} strokeWidth={1.75} />} etiqueta="Falta acción en RM" valor={kpis.falta} color="var(--danger)"
                    activo={fAccion === 'falta'} onClick={() => alternar(setFAccion, fAccion, 'falta')} />
                <Kpi icono={<Clock size={18} strokeWidth={1.75} />} etiqueta="En trámite" valor={kpis.en_tramite} color="var(--warning)"
                    activo={fAccion === 'en_tramite'} onClick={() => alternar(setFAccion, fAccion, 'en_tramite')} />
                <Kpi icono={<CheckCircle2 size={18} strokeWidth={1.75} />} etiqueta="Hechas" valor={kpis.hecha} color="var(--success)"
                    activo={fAccion === 'hecha'} onClick={() => alternar(setFAccion, fAccion, 'hecha')} />
                <Kpi icono={<Archive size={18} strokeWidth={1.75} />} etiqueta="Histórico sin ficha en RRHH" valor={kpis.historico}
                    activo={fAccion === 'historico'} onClick={() => alternar(setFAccion, fAccion, 'historico')} />
                <Kpi icono={<UserCog size={18} strokeWidth={1.75} />} etiqueta="Pymes: escalado a especialista" valor={kpis.especialista}
                    activo={fAccion === 'especialista'} onClick={() => alternar(setFAccion, fAccion, 'especialista')} />
                <Kpi icono={<Ban size={18} strokeWidth={1.75} />} etiqueta="No se gestionan (NUNCA / FRAUDE)" valor={kpis.no_gestionable}
                    activo={fAccion === 'no_gestionable'} onClick={() => alternar(setFAccion, fAccion, 'no_gestionable')} />
                <Kpi icono={<Database size={18} strokeWidth={1.75} />} etiqueta="Retiros que no están en el Excel" valor={kpis.gestor}
                    color={kpis.gestor ? 'var(--danger)' : undefined}
                    activo={fOrigen === ORIGEN.GESTOR} onClick={() => alternar(setFOrigen, fOrigen, ORIGEN.GESTOR)} />
            </div>

            {error && <div className="ai-badge ai-badge--danger" style={{ height: 'auto', padding: '10px 14px' }}>{error}</div>}

            <div className="ai-card">
                <div className="ai-toolbar" style={{ flexWrap: 'wrap' }}>
                    <div className="ai-search" style={{ flex: 1, minWidth: 220 }}>
                        <Search size={16} strokeWidth={1.75} />
                        <input
                            type="text"
                            placeholder="Buscar por cédula, nombre, campaña, requerimiento o novedad…"
                            value={busqueda}
                            onChange={(e) => setBusqueda(e.target.value)}
                            style={{ border: 0, outline: 'none', background: 'transparent', flex: 1, font: 'inherit', color: 'var(--ink)' }}
                        />
                    </div>
                    <select className="ai-input" style={{ width: 'auto' }} value={fCampania} onChange={(e) => setFCampania(e.target.value)} aria-label="Campaña">
                        <option value="">Todas las campañas</option>
                        {campanias.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <select className="ai-input" style={{ width: 'auto' }} value={fAccion} onChange={(e) => setFAccion(e.target.value)} aria-label="Acción en RM">
                        <option value="">Toda acción en RM</option>
                        {Object.entries(ACCIONES_RM).map(([v, a]) => <option key={v} value={v}>{a.texto}</option>)}
                    </select>
                    <select className="ai-input" style={{ width: 'auto' }} value={fOrigen} onChange={(e) => setFOrigen(e.target.value)} aria-label="Origen">
                        <option value="">Excel y Gestor</option>
                        <option value={ORIGEN.EXCEL}>Solo el Excel</option>
                        <option value={ORIGEN.GESTOR}>No están en el Excel</option>
                    </select>
                </div>

                {loading ? (
                    <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={24} className="animate-spin" /></div>
                ) : filtradas.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '48px 16px' }}>
                        <Archive size={40} strokeWidth={1.5} style={{ color: 'var(--ink-subtle)', margin: '0 auto 12px' }} />
                        <p style={{ font: '600 14px var(--font-sans)', color: 'var(--ink)' }}>
                            {datos.filas.length ? 'No hay bajas que coincidan con los filtros' : 'Carga el Excel de bajas para ver el histórico'}
                        </p>
                    </div>
                ) : (
                    <div style={{ overflowX: 'auto' }}>
                        <table className="ai-table ai-table--dense">
                            <thead>
                                <tr>
                                    <th>CEDULA</th>
                                    <th>NOMBRE</th>
                                    <th>CAMPAÑA</th>
                                    <th>ESTADO RM</th>
                                    <th title="FECHA DE ENVIO del Excel de bajas">RETIRO RM</th>
                                    <th>RQ</th>
                                    <th>ESTADO RQ</th>
                                    <th>ACCIÓN EN RM</th>
                                    <th aria-label="Ver detalle" />
                                </tr>
                            </thead>
                            <tbody>
                                {visibles.map((f) => (
                                    <tr key={f.id} style={f.accion_rm === 'falta' ? { background: 'var(--danger-soft, rgba(220, 38, 38, .06))' } : undefined}>
                                        <td className="ai-num">{f.cedula}</td>
                                        <td style={{ maxWidth: 260, whiteSpace: 'normal' }}>
                                            <div className="ai-person-name">{f.nombre || '—'}</div>
                                            <div className="ai-person-sub">
                                                {f.origen === ORIGEN.GESTOR
                                                    ? <span style={{ color: 'var(--danger)' }}>No está en el Excel de bajas · retiro {fechaDMA(f.fecha_retiro)}</span>
                                                    : [f.novedades, f.fecha_retiro && `Retiro RRHH ${fechaDMA(f.fecha_retiro)}`].filter(Boolean).join(' · ')}
                                            </div>
                                        </td>
                                        <td style={{ fontSize: 12, maxWidth: 120, whiteSpace: 'normal' }}>{f.campania || '—'}</td>
                                        <td style={{ fontSize: 12, maxWidth: 140, whiteSpace: 'normal' }}>{f.estado_rm || '—'}</td>
                                        <td className="ai-num" style={{ fontSize: 12, maxWidth: 120, whiteSpace: 'normal' }}>
                                            {fechaDMA(f.fecha_envio) || f.fecha_envio_texto || <span className="ai-muted">—</span>}
                                        </td>
                                        <td className="ai-num" style={{ fontSize: 12 }}>{f.requerimiento || '—'}</td>
                                        <td style={{ fontSize: 12, maxWidth: 150, whiteSpace: 'normal' }}>
                                            {f.estado_rq || '—'}
                                            {f.observacion && <div className="ai-person-sub">{f.observacion}</div>}
                                        </td>
                                        <td><AccionRM accion={f.accion_rm} titulo={f.accion_rm === 'historico' ? 'Sin ficha en RRHH: solo histórico, no se le agrega nada en la Red Maestra' : GESTION_RM_AYUDA[f.accion_rm]} /></td>
                                        <td>
                                            {f.users_company_id ? (
                                                <button className="ai-icon-btn" aria-label="Ver la Red Maestra del agente" title="Ver la Red Maestra del agente"
                                                    onClick={() => onAbrir(f.users_company_id)}>
                                                    <Eye size={16} strokeWidth={1.75} />
                                                </button>
                                            ) : null}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {!loading && filtradas.length > 0 && (
                    <Pagination
                        page={paginaSegura}
                        totalPages={totalPages}
                        totalItems={filtradas.length}
                        pageSize={pageSize}
                        onPageChange={setPage}
                        onPageSizeChange={setPageSize}
                        pageSizeOptions={PAGE_SIZES}
                        etiqueta="bajas"
                    />
                )}
            </div>

            {mostrarCargue && <CargueBajasModal onClose={() => setMostrarCargue(false)} onCargado={cargar} />}
        </>
    );
};

export default BajasRedMaestra;
