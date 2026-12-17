import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, X, Download } from 'lucide-react';
import { asistenciaService } from '../../services/api';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { nombrePropio } from '../../utils/formatoRRHH';

// Plantilla de la malla para el coordinador (backend asistencia.md §152), solo descarga: la misma de los jefes, con la
// gente de su equipo y de su centro de costo, o solo la gente directa de un coordinador. Días pasados (hasta 62 atrás)
// y futuros, hasta 62 días por plantilla. El coordinador no carga mallas: eso lo hace quien gestiona al equipo.

const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const masDias = (fecha, dias) => {
    const d = new Date(`${fecha}T12:00:00`);
    d.setDate(d.getDate() + dias);
    return d.toLocaleDateString('en-CA');
};
const MAX_DIAS_ATRAS = 62;

/** `equipo`: las personas de la vista (con coordinador_id y coordinador); `miId`: mi ficha, para marcar "yo". */
const DescargarMallaEquipoModal = ({ equipo, miId, onClose }) => {
    const [desde, setDesde] = useState(hoyBogota);
    const [hasta, setHasta] = useState(() => masDias(hoyBogota(), 6));
    const [coordinador, setCoordinador] = useState('');
    const [descargando, setDescargando] = useState(false);
    const [error, setError] = useState(null);
    const [aviso, setAviso] = useState(null);

    // Coordinadores de la gente que veo: el jefe inmediato de cada persona, con cuántas tiene.
    const coordinadores = useMemo(() => {
        const mapa = new Map();
        for (const e of equipo) {
            if (!e.coordinador_id) continue;
            const c = mapa.get(e.coordinador_id) ?? { id: e.coordinador_id, nombre: e.coordinador, personas: 0 };
            c.personas += 1;
            mapa.set(e.coordinador_id, c);
        }
        return [...mapa.values()].sort((a, b) => (Number(b.id) === Number(miId)) - (Number(a.id) === Number(miId))
            || String(a.nombre).localeCompare(String(b.nombre)));
    }, [equipo, miId]);

    const descargar = async () => {
        setDescargando(true);
        setError(null);
        setAviso(null);
        try {
            const r = await asistenciaService.descargarPlantillaMallaVistaEquipo({ desde, hasta, ...(coordinador ? { coordinador_id: coordinador } : {}) });
            guardarRespuesta(r, `plantilla_malla_${desde}_a_${hasta}.xlsx`);
            const personas = r.headers?.['x-total-personas'];
            setAviso(`Se descargó la plantilla${personas ? ` con ${personas} personas` : ''}.`);
        } catch (err) {
            setError(await mensajeDeErrorBlob(err, 'No se pudo descargar la plantilla'));
        } finally {
            setDescargando(false);
        }
    };

    return (
        <div className="ai-overlay" onClick={() => !descargando && onClose()}>
            <div className="ai-modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
                <div className="ai-modal-head">
                    <span className="ai-modal-icon"><FileSpreadsheet size={20} strokeWidth={1.75} /></span>
                    <div>
                        <h3 className="ai-modal-title">Descargar malla</h3>
                        <p className="ai-modal-sub">La plantilla de horarios, igual a la de los jefes, con los turnos que ya tienen asignados. Solo descarga.</p>
                    </div>
                    <button type="button" className="ai-icon-btn" onClick={onClose} disabled={descargando} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                </div>
                <div className="ai-modal-body ai-stack" style={{ gap: 12 }}>
                    <label className="ai-field">
                        <span className="ai-label">Personas</span>
                        <select className="ai-input" value={coordinador} onChange={(e) => setCoordinador(e.target.value)}>
                            <option value="">Todo mi equipo y mi centro de costo ({equipo.length})</option>
                            {coordinadores.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {Number(c.id) === Number(miId) ? 'Mi gente directa' : `Equipo de ${nombrePropio(c.nombre || '')}`} ({c.personas})
                                </option>
                            ))}
                        </select>
                    </label>
                    <div className="ai-row" style={{ gap: 12, flexWrap: 'wrap' }}>
                        <label className="ai-field">
                            <span className="ai-label">Desde</span>
                            <input type="date" className="ai-input" value={desde} min={masDias(hoyBogota(), -MAX_DIAS_ATRAS)}
                                onChange={(e) => { setDesde(e.target.value); if (e.target.value > hasta) setHasta(masDias(e.target.value, 6)); }} />
                        </label>
                        <label className="ai-field">
                            <span className="ai-label">Hasta</span>
                            <input type="date" className="ai-input" value={hasta} min={desde} max={masDias(desde, 61)} onChange={(e) => setHasta(e.target.value)} />
                        </label>
                    </div>
                    <p className="ai-muted" style={{ fontSize: 12, margin: 0 }}>
                        Fechas pasadas (hasta {MAX_DIAS_ATRAS} días atrás) o futuras, hasta 62 días por plantilla. Las mallas las carga quien gestiona al equipo.
                    </p>
                    {aviso && <p style={{ color: 'var(--success)', fontSize: 13, margin: 0 }}>{aviso}</p>}
                    {error && <p style={{ color: 'var(--danger)', fontSize: 13, margin: 0 }}>{error}</p>}
                </div>
                <div className="ai-modal-foot">
                    <button type="button" className="ai-btn ai-btn--secondary" onClick={onClose} disabled={descargando}>Cerrar</button>
                    <button type="button" className="ai-btn ai-btn--primary" onClick={descargar} disabled={descargando || !desde || !hasta}>
                        <Download size={15} /> {descargando ? 'Generando…' : 'Descargar plantilla'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default DescargarMallaEquipoModal;
