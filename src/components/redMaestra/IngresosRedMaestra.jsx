import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { redMaestraService } from '../../services/api';
import { formatearFecha } from '../../utils/fecha';
import { UserPlus, Loader2, Search } from 'lucide-react';
import { documentoRM, plano, ACCIONES_RM } from './redMaestraUtils';
import AccionRM from './AccionRM';

/**
 * Historial de ingresos de AGENTES de Claro registrados en RRHH (§73.8, solo agentes) (backend claude/modulo recursoshumanos.md §53): las fichas
 * que RRHH creó en el rango, para tramitar su ingreso en la Red Maestra. Desde §74.2: los agentes VIGENTES de Claro cuyo
 * ingreso aún no está hecho en la RM (falta acción o en trámite), sin importar la fecha; al quedar en ACTIVO RM pasan a
 * la pestaña Red Maestra. Las fechas, opcionales, acotan por cuándo RRHH registró la ficha.
 * "Sin requerimiento" = todavía no tiene ningún requerimiento registrado en la RM. Desde §74 cada ingreso trae su acción
 * en la RM (hecha con ACTIVO RM o el requerimiento de ingreso finalizado; en trámite; falta) y lo que falta va primero.
 */

// Instante UTC → "12 nov 2026, 3:40 p. m." en hora de Bogotá.
const fmtRegistro = (v) => (v ? new Date(v).toLocaleString('es-CO', {
    timeZone: 'America/Bogota', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
}) : '—');

const IngresosRedMaestra = ({ onAbrir, version }) => {
    const [desde, setDesde] = useState('');
    const [hasta, setHasta] = useState('');
    const [datos, setDatos] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [busqueda, setBusqueda] = useState('');
    const [soloSinReq, setSoloSinReq] = useState(false);
    const [soloFalta, setSoloFalta] = useState(false);

    const cargar = useCallback(async () => {
        try {
            setLoading(true);
            const params = {};
            if (desde) params.desde = desde;
            if (hasta) params.hasta = hasta;
            const { data } = await redMaestraService.ingresos(params);
            setDatos(data);
            setError('');
        } catch (err) {
            setError(err.response?.data?.message || 'No se pudieron cargar los nuevos ingresos');
        } finally {
            setLoading(false);
        }
    }, [desde, hasta]);

    useEffect(() => { cargar(); }, [cargar, version]);

    const filas = useMemo(() => {
        const q = plano(busqueda.trim());
        return (datos?.data || []).filter((r) =>
            (!soloSinReq || !r.total_requerimientos)
            && (!soloFalta || r.accion_rm === 'falta')
            && (!q || [r.nombre, r.cedula, r.usuario_ssff, r.campania, r.cargo].some((v) => plano(v).includes(q)))
        ).sort((a, b) => (ACCIONES_RM[a.accion_rm]?.orden ?? 9) - (ACCIONES_RM[b.accion_rm]?.orden ?? 9));
    }, [datos, busqueda, soloSinReq, soloFalta]);
    const falta = (datos?.data || []).filter((r) => r.accion_rm === 'falta').length;

    const sinRequerimiento = (datos?.data || []).filter((r) => !r.total_requerimientos).length;

    return (
        <div className="ai-card">
            <div className="ai-toolbar" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <div>
                    <label className="ai-overline" style={{ display: 'block', marginBottom: 4 }}>Registrados desde</label>
                    <input type="date" className="ai-input" value={desde} onChange={(e) => setDesde(e.target.value)} />
                </div>
                <div>
                    <label className="ai-overline" style={{ display: 'block', marginBottom: 4 }}>Hasta</label>
                    <input type="date" className="ai-input" value={hasta} onChange={(e) => setHasta(e.target.value)} />
                </div>
                <div className="ai-search" style={{ flex: 1, minWidth: 220 }}>
                    <Search size={16} strokeWidth={1.75} />
                    <input
                        type="text"
                        placeholder="Buscar por nombre, cédula, campaña o cargo…"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        style={{ border: 0, outline: 'none', background: 'transparent', flex: 1, font: 'inherit', color: 'var(--ink)' }}
                    />
                </div>
                <label className="ai-row" style={{ gap: 6, fontSize: 13, color: 'var(--ink-muted)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={soloSinReq} onChange={(e) => setSoloSinReq(e.target.checked)} />
                    Sin requerimiento ({sinRequerimiento})
                </label>
                <label className="ai-row" style={{ gap: 6, fontSize: 13, color: falta ? 'var(--danger)' : 'var(--ink-muted)', cursor: 'pointer' }}>
                    <input type="checkbox" checked={soloFalta} onChange={(e) => setSoloFalta(e.target.checked)} />
                    Falta acción en RM ({falta})
                </label>
            </div>

            {error && <div className="ai-badge ai-badge--danger" style={{ height: 'auto', padding: '10px 14px', margin: '0 16px 12px' }}>{error}</div>}

            {loading ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><Loader2 size={24} className="animate-spin" /></div>
            ) : filas.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '48px 16px' }}>
                    <UserPlus size={40} strokeWidth={1.5} style={{ color: 'var(--ink-subtle)', margin: '0 auto 12px' }} />
                    <p style={{ font: '600 14px var(--font-sans)', color: 'var(--ink)' }}>No hay ingresos pendientes en la Red Maestra</p>
                </div>
            ) : (
                <div style={{ overflowX: 'auto' }}>
                    <table className="ai-table ai-table--dense">
                        <thead>
                            <tr>
                                <th>Registrado en RRHH</th>
                                <th>Documento</th>
                                <th>Nombre completo</th>
                                <th>Campaña</th>
                                <th>Usuario SSFF</th>
                                <th>Ingreso</th>
                                <th>Acción en RM</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filas.map((r) => (
                                <tr key={r.id} onClick={() => onAbrir(r.id)} title="Ver y editar la Red Maestra de este agente"
                                    style={{ cursor: 'pointer', ...(r.accion_rm === 'falta' ? { background: 'var(--danger-soft, rgba(220, 38, 38, .06))' } : {}) }}>
                                    <td className="ai-num">{fmtRegistro(r.registrado_en)}</td>
                                    <td>
                                        <div className="ai-num">{r.cedula}</div>
                                        <div className="ai-person-sub">{documentoRM(r.tipo_documento)}</div>
                                    </td>
                                    <td>
                                        <div className="ai-person-name">{r.nombre}</div>
                                        {r.estado_contrato !== 'activo' && <div className="ai-person-sub">En el Gestor: {r.estado_contrato}</div>}
                                    </td>
                                    <td>
                                        <div>{r.campania || '—'}</div>
                                        {r.centro_costo && <div className="ai-person-sub">{r.centro_costo}</div>}
                                    </td>
                                    <td className="ai-num">{r.usuario_ssff || <span className="ai-muted">Sin registrar</span>}</td>
                                    <td className="ai-num">{formatearFecha(r.fecha_ingreso) || '—'}</td>
                                    <td style={{ maxWidth: 200, whiteSpace: 'normal' }}>
                                        <AccionRM accion={r.accion_rm} />
                                        <div className="ai-person-sub" style={{ marginTop: 2, fontSize: 11 }}>
                                            {[r.estado_rm, r.req_numero, r.req_estado].filter(Boolean).join(' · ') || 'Sin requerimiento'}
                                        </div>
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

export default IngresosRedMaestra;
