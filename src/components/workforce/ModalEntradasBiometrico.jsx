import React, { useState } from 'react';
import { Fingerprint, X, Download, Loader2 } from 'lucide-react';
import { workforceHorarioService } from '../../services/api';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { primeraMayuscula } from '../../utils/formatoRRHH';

// Fecha de hoy en Colombia (AAAA-MM-DD), sin depender de la zona del equipo.
const hoyBogota = () => new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
const primeroDelMes = (iso) => `${iso.slice(0, 8)}01`;
const MAX_DIAS = 62;
const diasEntre = (desde, hasta) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000) + 1;

/**
 * Excel de Workforce (backend asistencia.md §136): hora de entrada y de salida, día a día, del personal que se mide
 * solo por biométrico (staff y campañas sin AsisLock, como Pymes), de una campaña o de todas, en un rango.
 */
const ModalEntradasBiometrico = ({ campanias, campaniaInicial = '', onClose }) => {
    const hoy = hoyBogota();
    const [campania, setCampania] = useState(campaniaInicial);
    const [desde, setDesde] = useState(primeroDelMes(hoy));
    const [hasta, setHasta] = useState(hoy);
    const [descargando, setDescargando] = useState(false);
    const [error, setError] = useState(null);

    const errorRango = !desde || !hasta ? 'Indica desde y hasta'
        : hasta < desde ? 'La fecha final no puede ser anterior a la inicial'
            : diasEntre(desde, hasta) > MAX_DIAS ? `Máximo ${MAX_DIAS} días` : null;

    const descargar = async (ev) => {
        ev.preventDefault();
        if (errorRango) return;
        setDescargando(true);
        setError(null);
        try {
            const respuesta = await workforceHorarioService.descargarEntradasBiometrico({
                desde, hasta, ...(campania ? { campania_id: campania } : {})
            });
            guardarRespuesta(respuesta, `entradas_salidas_biometrico_${desde}_a_${hasta}.xlsx`);
            onClose();
        } catch (err) {
            setError(await mensajeDeErrorBlob(err, 'No se pudo descargar el Excel'));
        } finally {
            setDescargando(false);
        }
    };

    return (
        <div className="ai-overlay" onClick={onClose}>
            <form className="ai-modal" style={{ maxWidth: 520, width: '95vw' }} onClick={(ev) => ev.stopPropagation()} onSubmit={descargar}
                role="dialog" aria-modal="true" aria-label="Entradas y salidas del biométrico">
                <div className="ai-modal-head">
                    <span className="ai-modal-icon"><Fingerprint size={20} strokeWidth={1.75} /></span>
                    <div>
                        <h3 className="ai-modal-title">Entradas y salidas · biométrico</h3>
                        <p className="ai-modal-sub">Personal que se mide solo por el biométrico (staff y campañas sin AsisLock, como Pymes): hora de entrada y de salida de cada día.</p>
                    </div>
                    <button type="button" className="ai-icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                </div>
                <div className="ai-modal-body ai-stack">
                    <div className="ai-field">
                        <label className="ai-label" htmlFor="bio-campania">Campaña</label>
                        <select id="bio-campania" className="ai-input" value={campania} onChange={(e) => setCampania(e.target.value)}>
                            <option value="">Todas las campañas</option>
                            {campanias.map((c) => <option key={c.idcampania} value={c.idcampania}>{primeraMayuscula(c.nombre)}</option>)}
                        </select>
                    </div>
                    <div className="ai-form-grid">
                        <div className="ai-field">
                            <label className="ai-label" htmlFor="bio-desde">Desde</label>
                            <input id="bio-desde" type="date" className="ai-input" value={desde} max={hoy} onChange={(e) => setDesde(e.target.value)} required />
                        </div>
                        <div className="ai-field">
                            <label className="ai-label" htmlFor="bio-hasta">Hasta</label>
                            <input id="bio-hasta" type="date" className="ai-input" value={hasta} max={hoy} onChange={(e) => setHasta(e.target.value)} required />
                        </div>
                    </div>
                    <p className="ai-muted" style={{ margin: 0, fontSize: 13 }}>
                        Máximo {MAX_DIAS} días. La jornada de hoy aún no tiene salida: el Excel trae también la última marcación del biométrico.
                    </p>
                    {(errorRango || error) && <p role="alert" style={{ margin: 0, color: 'var(--danger)', fontSize: 13 }}>{error || errorRango}</p>}
                </div>
                <div className="ai-modal-foot">
                    <button type="button" className="ai-btn ai-btn--secondary" onClick={onClose} disabled={descargando}>Cancelar</button>
                    <button type="submit" className="ai-btn ai-btn--primary" disabled={descargando || !!errorRango}>
                        {descargando ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} strokeWidth={2} />}
                        {descargando ? ' Descargando…' : ' Descargar Excel'}
                    </button>
                </div>
            </form>
        </div>
    );
};

export default ModalEntradasBiometrico;
