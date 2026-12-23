import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { redMaestraService } from '../../services/api';
import { formatearFecha } from '../../utils/fecha';
import { UserMinus, Loader2, Search, Check } from 'lucide-react';
import { documentoRM, plano, hoyBogota, fechaDMA, ACCIONES_RM } from './redMaestraUtils';
import AccionRM from './AccionRM';

/**
 * Retirados de Claro (agentes) que todavía no tienen el requerimiento de retiro FINALIZADA, de cualquier mes (§74.8):
 * al finalizarse pasan a la pestaña Bajas. Antes (§74) eran solo los del mes en curso. Con su acción en la
 * Red Maestra (hecha / en trámite / falta, cruzando la RM del Gestor y el Excel de bajas) y la fecha de su retiro en
 * la RM, que registra el jefe autorizado desde su portal (Equipo → Retiros) o el admin aquí (solo T&T).
 * Backend: claude/modulo recursoshumanos.md §53 y §74, asistencia.md §59.
 */

const CeldaFechaRm = ({ fila, onGuardado }) => {
    const [valor, setValor] = useState(fila.fecha_retiro_rm || '');
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => { setValor(fila.fecha_retiro_rm || ''); }, [fila.fecha_retiro_rm]);

    const cambiado = valor !== (fila.fecha_retiro_rm || '');
    const guardar = async () => {
        try {
            setGuardando(true);
            setError('');
            await redMaestraService.guardarRetiroRm(fila.id, valor);
            onGuardado();
        } catch (err) {
            setError(err.response?.data?.message || 'No se pudo guardar');
        } finally {
            setGuardando(false);
        }
    };

    return (
        <div onClick={(e) => e.stopPropagation()}>
            <div className="ai-row" style={{ gap: 6 }}>
                <input type="date" className="ai-input" style={{ width: 150, height: 34 }} value={valor}
                    min={fila.fecha_ingreso || undefined} max={hoyBogota()}
                    onChange={(e) => setValor(e.target.value)} aria-label="Fecha de retiro en Red Maestra" />
                {cambiado && (
                    <button className="ai-icon-btn ai-icon-btn--outline" onClick={guardar} disabled={guardando} aria-label="Guardar fecha" title="Guardar">
                        {guardando ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} strokeWidth={2} />}
                    </button>
                )}
            </div>
            {error && <div style={{ color: 'var(--danger)', fontSize: 12, marginTop: 4 }}>{error}</div>}
            {fila.retiro_rm_registrado_por && !cambiado && (
                <div className="ai-person-sub" style={{ marginTop: 2 }}>por {fila.retiro_rm_registrado_por}</div>
            )}
        </div>
    );
};

const RetirosRedMaestra = ({ onAbrir, version, onCambio }) => {
    const [datos, setDatos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busqueda, setBusqueda] = useState('');
    // Por defecto todos: así el admin ve la fecha que registró el jefe (con quién la puso), no solo los pendientes (§64).
    const [soloPendientes, setSoloPendientes] = useState(false);
    const [fAccion, setFAccion] = useState('');

    const cargar = useCallback(async ({ silencioso = false } = {}) => {
        try {
            if (!silencioso) setLoading(true);
            // Los que no están finalizados, de cualquier mes (§74.8).
            const { data } = await redMaestraService.retiros({ pendientes: 1 });
            setDatos(data.data || []);
            setError('');
        } catch (err) {
            setError(err.response?.data?.message || 'No se pudieron cargar los retiros');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { cargar(); }, [cargar, version]);

    const pendientes = datos.filter((r) => r.pendiente).length;
    const porAccion = (a) => datos.filter((r) => r.accion_rm === a).length;
    const filas = useMemo(() => {
        const q = plano(busqueda.trim());
        return datos.filter((r) =>
            (!soloPendientes || r.pendiente)
            && (!fAccion || r.accion_rm === fAccion)
            && (!q || [r.nombre, r.cedula, r.campania, r.jefe_inmediato, r.jefe_area, r.req_numero].some((v) => plano(v).includes(q)))
        ).sort((a, b) => (ACCIONES_RM[a.accion_rm]?.orden ?? 9) - (ACCIONES_RM[b.accion_rm]?.orden ?? 9));
    }, [datos, busqueda, soloPendientes, fAccion]);

    const alGuardar = () => { cargar({ silencioso: true }); onCambio?.(); };

    return (
        <div className="ai-card">
            <div className="ai-toolbar" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ flexBasis: '100%', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ font: '600 14px var(--font-sans)', color: 'var(--ink)' }}>Retiros sin finalizar en la RM</span>
                    <span className="ai-help">· pasan a Bajas cuando su requerimiento de retiro queda FINALIZADA ·</span>
                    {Object.entries(ACCIONES_RM).filter(([v]) => v === 'falta' || v === 'en_tramite' || (['especialista', 'no_gestionable'].includes(v) && porAccion(v) > 0)).map(([v, a]) => (
                        <button key={v} type="button" onClick={() => setFAccion(fAccion === v ? '' : v)} aria-pressed={fAccion === v}
                            className={`ai-badge ${a.clase}`} style={{ cursor: 'pointer', border: fAccion === v ? '2px solid currentColor' : undefined }}>
                            {a.texto}: {porAccion(v)}
                        </button>
                    ))}
                </div>
                <div className="ai-search" style={{ flex: 1, minWidth: 220 }}>
                    <Search size={16} strokeWidth={1.75} />
                    <input
                        type="text"
                        placeholder="Buscar por nombre, cédula, campaña, jefe o requerimiento…"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        style={{ border: 0, outline: 'none', background: 'transparent', flex: 1, font: 'inherit', color: 'var(--ink)' }}
                    />
                </div>
                <label className="ai-row" style={{ gap: 6, fontSize: 13, color: 'var(--ink-muted)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={soloPendientes} onChange={(e) => setSoloPendientes(e.target.checked)} />
                    Sin fecha de retiro en RM, T&T ({pendientes})
                </label>
            </div>

            {error && <div className="ai-badge ai-badge--danger" style={{ height: 'auto', padding: '10px 14px', margin: '0 16px 12px' }}>{error}</div>}

            {loading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={24} className="animate-spin" /></div>
            ) : filas.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 16px' }}>
                    <UserMinus size={40} strokeWidth={1.5} style={{ color: 'var(--ink-subtle)', margin: '0 auto 12px' }} />
                    <p style={{ font: '600 14px var(--font-sans)', color: 'var(--ink)' }}>
                        {soloPendientes || fAccion ? 'No hay retiros que coincidan con los filtros' : 'No hay retiros sin finalizar en la Red Maestra'}
                    </p>
                </div>
            ) : (
                <div style={{ overflowX: 'auto' }}>
                    <table className="ai-table ai-table--dense">
                        <thead>
                            <tr>
                                <th>Documento</th>
                                <th>Nombre completo</th>
                                <th>Campaña</th>
                                <th>Jefes</th>
                                <th>Retiro RRHH</th>
                                <th>Acción en RM</th>
                                <th>Retiro Red Maestra</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filas.map((r) => (
                                <tr key={r.id} onClick={() => onAbrir(r.id)}
                                    style={{ cursor: 'pointer', ...(r.accion_rm === 'falta' ? { background: 'var(--danger-soft, rgba(220, 38, 38, .06))' } : {}) }}>
                                    <td>
                                        <div className="ai-num">{r.cedula}</div>
                                        <div className="ai-person-sub">{documentoRM(r.tipo_documento)}</div>
                                    </td>
                                    <td>
                                        <div className="ai-person-name">{r.nombre}</div>
                                        {r.cargo && <div className="ai-person-sub">{r.cargo}</div>}
                                    </td>
                                    <td>
                                        <div>{r.campania || '—'}</div>
                                        {r.centro_costo && <div className="ai-person-sub">{r.centro_costo}</div>}
                                    </td>
                                    <td style={{ fontSize: 12, maxWidth: 220, whiteSpace: 'normal' }}>
                                        <div>{r.jefe_inmediato ? `Coord.: ${r.jefe_inmediato}` : '—'}</div>
                                        {r.jefe_area && <div className="ai-person-sub">Área: {r.jefe_area}</div>}
                                    </td>
                                    <td>
                                        <div className="ai-num">{formatearFecha(r.fecha_retiro)}</div>
                                        {r.tipo_retiro && <div className="ai-person-sub">{r.tipo_retiro}</div>}
                                        {/* La lista va por cuándo RRHH registró el retiro, el más reciente primero (§122.3). */}
                                        {r.retiro_registrado_en && (
                                            <div className="ai-person-sub" title="Cuándo RRHH registró el retiro">
                                                Registrado {new Date(r.retiro_registrado_en).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' })}
                                            </div>
                                        )}
                                    </td>
                                    <td style={{ maxWidth: 190, whiteSpace: 'normal' }}>
                                        <AccionRM accion={r.accion_rm} titulo={r.fuente_accion === 'excel' ? 'Según el Excel de bajas' : 'Según la Red Maestra'} />
                                        <div className="ai-person-sub" style={{ marginTop: 2, fontSize: 11 }}>
                                            {[r.estado_rm_excel || r.estado_rm, r.req_numero, fechaDMA(r.req_fecha_envio), r.req_estado].filter(Boolean).join(' · ')
                                                || 'Sin requerimiento de retiro'}
                                        </div>
                                    </td>
                                    <td>
                                        <CeldaFechaRm fila={r} onGuardado={alGuardar} />
                                        {r.pendiente && <span className="ai-badge ai-badge--warning" style={{ marginTop: 4 }}>Pendiente</span>}
                                        {!r.aplica_fecha_rm && !r.fecha_retiro_rm && (
                                            <div className="ai-person-sub" title="La fecha de retiro en la RM solo se registra para la campaña T&T">No aplica (solo T&T)</div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};

export default RetirosRedMaestra;
