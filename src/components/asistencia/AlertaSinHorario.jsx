import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, X, ChevronDown, ChevronRight } from 'lucide-react';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import { fechaCorta, diasDelRango, textoDiasSinHorario } from '../../utils/coberturaMalla';

const VISIBLES = 8;

/**
 * Alerta después de cargar la malla (asistencia.md §110): qué personas a cargo del jefe quedaron sin horario en los días
 * que cubre la malla, para que las cargue. Si todos quedaron cubiertos, lo confirma en verde. Se queda hasta que el jefe
 * la cierra. `cobertura` = respuesta del servidor ({ desde, hasta, total_personas, personas }).
 */
const AlertaSinHorario = ({ cobertura, onCerrar }) => {
    const [verTodas, setVerTodas] = useState(false);
    if (!cobertura) return null;
    const { personas, desde, hasta, total_personas: total } = cobertura;
    const rango = desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} al ${fechaCorta(hasta)}`;
    const totalDias = diasDelRango(desde, hasta);

    if (personas.length === 0) {
        return (
            <div role="status" style={{ ...CAJA, background: 'var(--success-soft, #e3f4e7)', borderColor: 'var(--success)', color: 'var(--ink)' }}>
                <CheckCircle2 size={20} strokeWidth={2} style={{ color: 'var(--success)', flex: 'none' }} aria-hidden="true" />
                <div style={{ flex: 1 }}><strong>Todo tu equipo tiene horario</strong> del {rango}: {total} {total === 1 ? 'persona' : 'personas'}.</div>
                <button type="button" className="ai-icon-btn" onClick={onCerrar} aria-label="Cerrar aviso"><X size={16} /></button>
            </div>
        );
    }

    const lista = verTodas ? personas : personas.slice(0, VISIBLES);
    return (
        <div role="alert" style={{ ...CAJA, background: 'var(--warning-soft)', borderColor: 'var(--warning)', alignItems: 'flex-start', color: 'var(--ink)' }}>
            <AlertTriangle size={22} strokeWidth={2} style={{ color: 'var(--warning)', flex: 'none', marginTop: 2 }} aria-hidden="true" />
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                    {personas.length} de {total} {total === 1 ? 'persona' : 'personas'} a tu cargo {personas.length === 1 ? 'quedó' : 'quedaron'} sin horario del {rango}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted, inherit)', margin: '2px 0 10px' }}>
                    La malla se cargó, pero a estas personas les faltan días. Cárgalas en otra malla o asígnales el turno en la grilla.
                    No cuentan los días con novedad de RRHH (vacaciones, incapacidad…) ni los anteriores al ingreso.
                </div>
                <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                        <thead>
                            <tr style={{ textAlign: 'left', fontSize: 11.5, color: 'var(--ink-muted, inherit)' }}>
                                <th style={TH}>Persona</th><th style={TH}>Cédula</th><th style={TH}>Cargo · centro de costo</th><th style={TH}>Días sin horario</th>
                            </tr>
                        </thead>
                        <tbody>
                            {lista.map((p) => (
                                <tr key={p.users_company_id} style={{ borderTop: '1px solid var(--warning)' }}>
                                    <td style={{ ...TD, fontWeight: 700 }}>{nombrePropio(p.nombre)}</td>
                                    <td style={TD}>{p.cedula || '—'}</td>
                                    <td style={TD}>{[p.cargo && primeraMayuscula(p.cargo), p.centro_costo].filter(Boolean).join(' · ') || '—'}</td>
                                    <td style={TD} title={p.fechas.map(fechaCorta).join(', ')}>{textoDiasSinHorario(p.fechas, totalDias)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {personas.length > VISIBLES && (
                    <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" style={{ marginTop: 8 }} onClick={() => setVerTodas((v) => !v)} aria-expanded={verTodas}>
                        {verTodas ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        {verTodas ? 'Ver menos' : `Ver las ${personas.length} personas`}
                    </button>
                )}
            </div>
            <button type="button" className="ai-icon-btn" onClick={onCerrar} aria-label="Cerrar alerta"><X size={16} /></button>
        </div>
    );
};

const CAJA = { display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', marginBottom: 14, borderRadius: 12, border: '1px solid', borderLeftWidth: 5 };
const TH = { padding: '4px 10px 4px 0', fontWeight: 600 };
const TD = { padding: '6px 10px 6px 0', verticalAlign: 'top' };

export default AlertaSinHorario;
