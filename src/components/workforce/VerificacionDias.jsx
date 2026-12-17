import React, { useMemo, useState } from 'react';
import { CheckCircle2, X, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { nombrePropio } from '../../utils/formatoRRHH';
import BiometricoDiasPasados from './BiometricoDiasPasados';

// Verificación de los días pasados que Workforce asigna, edita o carga con la malla (backend recursoshumanos §78): cada
// día se recalcula contra su horario y aquí se ve cómo estaba y cómo queda —puntual, tarde, ausente, novedad de RRHH,
// descanso o trabajo en descanso— y si cambió. En la vista previa de la malla es una simulación: no se guardó nada.

export const RESULTADO = {
    ausente: { label: 'Ausente', badge: 'ai-badge--danger' },
    tarde: { label: 'Tarde', badge: 'ai-badge--warning' },
    trabajo_en_descanso: { label: 'Trabajó en su descanso', badge: 'ai-badge--warning' },
    sin_horario: { label: 'Sin horario', badge: 'ai-badge--warning' },
    sin_jornada: { label: 'Sin registro', badge: 'ai-badge--neutral' },
    abierta: { label: 'Abierta', badge: 'ai-badge--info' },
    novedad: { label: 'Novedad RRHH', badge: 'ai-badge--info' },
    puntual: { label: 'Puntual', badge: 'ai-badge--success' },
    descanso: { label: 'Descanso', badge: 'ai-badge--neutral' }
};

const fechaCorta = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
const horaBogota = (v) => (v ? new Date(v).toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit', hour12: false }) : null);
const hhmm = (t) => String(t ?? '').slice(0, 5);
const retraso = (seg, min) => {
    const s = seg ?? min * 60;
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
};

/** Texto de una jornada (antes o después del recálculo). */
export function textoJornada(j) {
    if (!j) return 'Sin calcular';
    if (j.estado === 'ausente') return 'Ausente';
    const entro = horaBogota(j.hora_entrada_real);
    if (['en_curso', 'en_pausa'].includes(j.estado)) return `Abierta${entro ? ` · entró ${entro}` : ''}`;
    if (!j.con_horario) return `Sin horario${entro ? ` · entró ${entro}` : ''}`;
    if (j.minutos_tarde > 0) return `Tarde ${retraso(j.segundos_tarde, j.minutos_tarde)}${entro ? ` · entró ${entro}` : ''}`;
    return `Puntual${entro ? ` · entró ${entro}` : ''}`;
}
const textoTurno = (h) => (!h ? 'Sin horario' : h.es_descanso ? 'Descanso' : `${hhmm(h.hora_entrada)}–${hhmm(h.hora_salida)}`);

const KPIS = ['puntual', 'tarde', 'ausente', 'novedad', 'descanso', 'trabajo_en_descanso'];

/**
 * @param {{ resumen, detalle, truncado }} verificacion  la que devuelve el backend
 * @param {boolean} simulacion  vista previa: aún no se guardó
 */
const VerificacionDias = ({ verificacion, simulacion = false }) => {
    const [resultado, setResultado] = useState('');
    const [soloCambios, setSoloCambios] = useState(false);
    const [busqueda, setBusqueda] = useState('');
    const { resumen, detalle = [], truncado } = verificacion || {};

    const filas = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return detalle.filter((d) => (!resultado || d.resultado === resultado) && (!soloCambios || d.cambio)
            && (!q || (d.nombre || '').toLowerCase().includes(q) || String(d.cedula || '').includes(q)));
    }, [detalle, resultado, soloCambios, busqueda]);
    const visibles = filas.slice(0, 500);

    if (!verificacion) return null;

    const descargar = () => {
        const hoja = XLSX.utils.json_to_sheet(filas.map((d) => ({
            'Cédula': d.cedula, Nombre: d.nombre, 'Campaña': d.campania, 'Centro de costo': d.centro_costo, Fecha: d.fecha,
            Turno: textoTurno(d.horario), Antes: textoJornada(d.antes), Ahora: textoJornada(d.despues),
            Resultado: RESULTADO[d.resultado]?.label || d.resultado, 'Novedad RRHH': d.novedad || '', 'Cambió': d.cambio ? 'Sí' : 'No'
        })));
        const libro = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(libro, hoja, 'Verificación');
        XLSX.writeFile(libro, `verificacion_${resumen.desde}_a_${resumen.hasta}.xlsx`);
    };

    return (
        <div className="ai-stack" style={{ gap: 10 }}>
            <p className="ai-muted" style={{ fontSize: 13, margin: 0 }}>
                {simulacion
                    ? <>Así quedaría la asistencia de los <b>{resumen.dias}</b> días pasados de <b>{resumen.personas}</b> personas ({fechaCorta(resumen.desde)} – {fechaCorta(resumen.hasta)}) al aplicar. Todavía no se guardó nada.</>
                    : <>Se recalculó la asistencia de <b>{resumen.dias}</b> días pasados de <b>{resumen.personas}</b> personas ({fechaCorta(resumen.desde)} – {fechaCorta(resumen.hasta)}).</>}
                {' '}<b>{resumen.cambiaron}</b> {resumen.cambiaron === 1 ? 'día cambia' : 'días cambian'} respecto a como estaban.
            </p>
            <div className="ai-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                {KPIS.filter((k) => resumen[k] > 0).map((k) => (
                    <button key={k} type="button" className={`ai-badge ${RESULTADO[k].badge}`} style={{ cursor: 'pointer', border: resultado === k ? '2px solid currentColor' : undefined }}
                        onClick={() => setResultado(resultado === k ? '' : k)}>
                        {RESULTADO[k].label}: {resumen[k]}
                    </button>
                ))}
                {['sin_horario', 'sin_jornada', 'abierta'].filter((k) => resumen[k] > 0).map((k) => (
                    <button key={k} type="button" className={`ai-badge ${RESULTADO[k].badge}`} style={{ cursor: 'pointer' }} onClick={() => setResultado(resultado === k ? '' : k)}>
                        {RESULTADO[k].label}: {resumen[k]}
                    </button>
                ))}
            </div>
            <div className="ai-row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input className="ai-input" style={{ maxWidth: 260 }} placeholder="Buscar por nombre o cédula..." value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
                <select className="ai-input" style={{ maxWidth: 220 }} value={resultado} onChange={(e) => setResultado(e.target.value)} aria-label="Resultado">
                    <option value="">Todos los resultados</option>
                    {Object.entries(RESULTADO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                    <input type="checkbox" checked={soloCambios} onChange={(e) => setSoloCambios(e.target.checked)} /> Solo los que cambian
                </label>
                <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={descargar} disabled={filas.length === 0} style={{ marginLeft: 'auto' }}>
                    <Download size={14} /> Descargar ({filas.length})
                </button>
            </div>
            {truncado && <p className="ai-muted" style={{ fontSize: 12, margin: 0 }}>Se muestran los primeros {detalle.length} días (los de revisar primero); el resumen de arriba cuenta todos.</p>}
            <table className="ai-table ai-table--dense">
                <thead><tr><th>Persona</th><th>Fecha</th><th>Turno</th><th>Antes</th><th>Ahora</th><th>Resultado</th></tr></thead>
                <tbody>
                    {visibles.map((d) => (
                        <tr key={`${d.users_company_id}-${d.fecha}`}>
                            <td style={{ whiteSpace: 'normal' }}>{d.nombre ? nombrePropio(d.nombre) : '—'}<div className="ai-muted" style={{ fontSize: 12 }}>{d.cedula || ''}</div></td>
                            <td className="ai-num" style={{ whiteSpace: 'nowrap' }}>{fechaCorta(d.fecha)}</td>
                            <td className="ai-num">{textoTurno(d.horario)}</td>
                            <td className="ai-muted">{textoJornada(d.antes)}</td>
                            <td style={{ fontWeight: d.cambio ? 600 : 400 }}>{textoJornada(d.despues)}</td>
                            <td>
                                <span className={`ai-badge ${RESULTADO[d.resultado]?.badge || 'ai-badge--neutral'}`}>{RESULTADO[d.resultado]?.label || d.resultado}</span>
                                {d.novedad && <div className="ai-muted" style={{ fontSize: 11 }}>{d.novedad}</div>}
                            </td>
                        </tr>
                    ))}
                    {visibles.length === 0 && <tr><td colSpan={6} className="ai-muted" style={{ textAlign: 'center', padding: 16 }}>Ningún día con ese filtro.</td></tr>}
                </tbody>
            </table>
            {filas.length > visibles.length && <p className="ai-muted" style={{ fontSize: 12, margin: 0 }}>Se ven 500 de {filas.length}; filtra o descarga el Excel para ver todos.</p>}
        </div>
    );
};

/**
 * Modal con la verificación después de guardar (asignar, editar o aplicar la malla). `biometrico`: id de la consulta a
 * ZKBio de esos días (§155), que se muestra arriba mientras avanza.
 */
export const ModalVerificacion = ({ verificacion, biometrico = null, titulo = 'Asistencia recalculada', onClose }) => (
    <div className="ai-overlay" onClick={onClose}>
        <div className="ai-modal" style={{ maxWidth: 980 }} onClick={(e) => e.stopPropagation()}>
            <div className="ai-modal-head">
                <span className="ai-modal-icon"><CheckCircle2 size={20} strokeWidth={1.75} /></span>
                <div>
                    <h3 className="ai-modal-title">{titulo}</h3>
                    <p className="ai-modal-sub">Revisa cómo quedó cada día pasado. Si algo no cuadra, corrige el horario y vuelve a guardarlo: se recalcula otra vez.</p>
                </div>
                <button type="button" className="ai-icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
            </div>
            <div className="ai-modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
                {biometrico && <BiometricoDiasPasados id={biometrico} />}
                <VerificacionDias verificacion={verificacion} />
            </div>
            <div className="ai-modal-foot">
                <button type="button" className="ai-btn ai-btn--primary" onClick={onClose}>Listo</button>
            </div>
        </div>
    </div>
);

export default VerificacionDias;
