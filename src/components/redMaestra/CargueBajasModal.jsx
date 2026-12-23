import React, { useRef, useState } from 'react';
import { redMaestraService } from '../../services/api';
import { FileSpreadsheet, Upload, X, Loader2, AlertTriangle, CheckCircle, File } from 'lucide-react';

/**
 * Cargue del Excel de bajas de la Red Maestra ("BAJAS PLANTILLA RM ASISTE", §74). Cada cargue REEMPLAZA las bajas:
 * la pestaña queda igual al archivo. Primero la vista previa; nada se guarda hasta confirmar.
 */

const PASO = { SELECCION: 'seleccion', PREVIEW: 'preview', LISTO: 'listo' };

const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-CO', {
    timeZone: 'America/Bogota', day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'
}) : '');

// Mensaje del error con la causa real: sin respuesta (red), ruta inexistente (backend sin desplegar) o el del servidor.
const mensajeError = (err, porDefecto) => {
    if (err.response?.data?.message) return err.response.data.message;
    if (!err.response) return 'No hubo respuesta del servidor. Revisa la conexión y vuelve a intentarlo.';
    if (err.response.status === 404) return 'El servidor todavía no tiene el cargue de bajas: falta desplegar el backend nuevo (§74) y correr la migración 119.';
    if (err.response.status === 413) return 'El archivo es demasiado grande para el servidor.';
    return `${porDefecto} (error ${err.response.status}).`;
};

const CargueBajasModal = ({ onClose, onCargado }) => {
    const inputRef = useRef(null);
    const [paso, setPaso] = useState(PASO.SELECCION);
    const [archivo, setArchivo] = useState(null);
    const [preview, setPreview] = useState(null);
    const [resultado, setResultado] = useState(null);
    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState('');

    const formData = (f) => {
        const fd = new FormData();
        fd.append('archivo', f);
        return fd;
    };

    const procesar = async (f) => {
        if (!f) return;
        if (!/\.(xlsx|xls)$/i.test(f.name)) {
            setError('El archivo debe ser Excel (.xlsx o .xls)');
            return;
        }
        try {
            setCargando(true);
            setError('');
            setArchivo(f);
            const { data } = await redMaestraService.previewCargueBajas(formData(f));
            setPreview(data.data);
            setPaso(PASO.PREVIEW);
        } catch (err) {
            setError(mensajeError(err, 'No se pudo leer el archivo'));
        } finally {
            setCargando(false);
        }
    };

    const confirmar = async () => {
        try {
            setCargando(true);
            setError('');
            const { data } = await redMaestraService.confirmarCargueBajas(formData(archivo));
            setResultado(data.data);
            setPaso(PASO.LISTO);
            onCargado?.();
        } catch (err) {
            setError(mensajeError(err, 'No se pudo cargar el archivo'));
        } finally {
            setCargando(false);
        }
    };

    const reiniciar = () => {
        setPaso(PASO.SELECCION);
        setArchivo(null);
        setPreview(null);
        setError('');
        if (inputRef.current) inputRef.current.value = '';
    };

    return (
        <div className="ai-overlay ai-scope" onClick={cargando ? undefined : onClose}>
            <div className="ai-modal" style={{ width: 'min(680px, calc(100vw - 32px))' }} onClick={(e) => e.stopPropagation()}>
                <div className="ai-modal-head">
                    <span className="ai-modal-icon"><FileSpreadsheet size={20} strokeWidth={1.75} /></span>
                    <div>
                        <h2 className="ai-modal-title">Cargar Excel de bajas</h2>
                        <p className="ai-modal-sub">El histórico de bajas de la Red Maestra; la pestaña Bajas queda igual al archivo</p>
                    </div>
                    <button className="ai-icon-btn" onClick={onClose} aria-label="Cerrar" disabled={cargando}><X size={18} strokeWidth={1.75} /></button>
                </div>

                <div className="ai-modal-body">
                    {error && (
                        <div className="ai-badge ai-badge--danger" style={{ height: 'auto', padding: '10px 14px', width: '100%', marginBottom: 16, whiteSpace: 'normal' }}>
                            <AlertTriangle size={14} strokeWidth={1.75} /> {error}
                        </div>
                    )}

                    {paso === PASO.SELECCION && (
                        <div className="ai-stack">
                            <div
                                className="ai-drop"
                                onDragOver={(e) => e.preventDefault()}
                                onDrop={(e) => { e.preventDefault(); procesar(e.dataTransfer.files?.[0]); }}
                            >
                                <span className="ai-modal-icon">
                                    {cargando ? <Loader2 size={22} strokeWidth={1.75} className="animate-spin" /> : <Upload size={22} strokeWidth={1.75} />}
                                </span>
                                <p style={{ margin: 0, fontWeight: 600, color: 'var(--ink)' }}>
                                    {cargando ? 'Leyendo archivo…' : (
                                        <>Arrastra tu archivo aquí o <button type="button" onClick={() => inputRef.current?.click()} style={{ background: 'none', border: 0, padding: 0, color: 'var(--primary)', font: 'inherit', cursor: 'pointer' }}>selecciónalo</button></>
                                    )}
                                </p>
                                <p className="ai-help">.xlsx sin contraseña · máximo 15 MB</p>
                                <input ref={inputRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={(e) => procesar(e.target.files?.[0])} />
                            </div>
                            <ul className="ai-help" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
                                <li>Columnas por nombre: CEDULA (obligatoria), Nombre, Cargo, Campaña, NOVEDADES, Estado, ESTA REAL RM, ESTADO RM, RQ ESCALADO, FECHA DE ENVIO, OBSERVACIÓN y ESTADO RQ.</li>
                                <li>Todo se guarda tal cual, aunque la cédula no tenga ficha en RRHH. Si la tiene, la fila se enlaza con el empleado.</li>
                                <li>FECHA DE ENVIO es la fecha de retiro en la Red Maestra: se registra a cada retirado de Claro que todavía no la tiene (no se cambia la que ya puso el jefe o el admin).</li>
                                <li>El cargue reemplaza las bajas del cargue anterior: sube siempre el archivo completo y al día.</li>
                            </ul>
                        </div>
                    )}

                    {paso === PASO.PREVIEW && preview && (
                        <div className="ai-stack">
                            <div className="ai-file">
                                <span className="ai-modal-icon" style={{ width: 36, height: 36 }}><File size={16} strokeWidth={1.75} /></span>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <p style={{ margin: 0, fontWeight: 600, fontSize: 14, color: 'var(--ink)' }}>{archivo?.name}</p>
                                    <p className="ai-help" style={{ margin: 0 }}>
                                        Hoja "{preview.hoja}" · {preview.total_filas} filas · {preview.cedulas} cédulas · {preview.con_ficha} con ficha en RRHH
                                    </p>
                                </div>
                            </div>

                            <div className="ai-kpi-strip" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                                <div><div><p className="ai-kpi-label">Hechas</p><p className="ai-kpi-value ai-num" style={{ color: 'var(--success)' }}>{preview.hechas}</p></div></div>
                                <div><div><p className="ai-kpi-label">En trámite</p><p className="ai-kpi-value ai-num" style={{ color: 'var(--warning)' }}>{preview.en_tramite}</p></div></div>
                                <div><div><p className="ai-kpi-label">Falta acción</p><p className="ai-kpi-value ai-num" style={{ color: 'var(--danger)' }}>{preview.falta}</p></div></div>
                                <div><div><p className="ai-kpi-label">Histórico sin ficha</p><p className="ai-kpi-value ai-num">{preview.historico}</p></div></div>
                                <div><div><p className="ai-kpi-label">Pymes: escalado a especialista</p><p className="ai-kpi-value ai-num">{preview.especialista ?? 0}</p></div></div>
                                <div><div><p className="ai-kpi-label">No se gestionan</p><p className="ai-kpi-value ai-num">{preview.no_gestionable ?? 0}</p></div></div>
                            </div>

                            <div className="ai-badge ai-badge--info" style={{ height: 'auto', padding: '10px 14px', whiteSpace: 'normal', display: 'block' }}>
                                {preview.fechas_retiro_rm
                                    ? `Se registrará la fecha de retiro en la Red Maestra (FECHA DE ENVIO) a ${preview.fechas_retiro_rm} retirados de Claro que no la tenían.`
                                    : 'Ningún retirado de Claro sin fecha de retiro en la RM tiene FECHA DE ENVIO en este Excel.'}
                            </div>

                            {preview.columnas_no_encontradas.length > 0 && (
                                <div className="ai-badge ai-badge--warning" style={{ height: 'auto', padding: '10px 14px', whiteSpace: 'normal', display: 'block' }}>
                                    No se encontraron las columnas: {preview.columnas_no_encontradas.join(', ')}. Quedarán vacías.
                                </div>
                            )}
                            {preview.sin_cedula.length > 0 && (
                                <div className="ai-badge ai-badge--warning" style={{ height: 'auto', padding: '10px 14px', whiteSpace: 'normal', display: 'block' }}>
                                    {preview.sin_cedula.length} filas sin cédula no se cargan (filas {preview.sin_cedula.slice(0, 15).join(', ')}{preview.sin_cedula.length > 15 ? '…' : ''}).
                                </div>
                            )}
                            <div className="ai-badge ai-badge--info" style={{ height: 'auto', padding: '10px 14px', whiteSpace: 'normal', display: 'block' }}>
                                {preview.actual
                                    ? `Reemplaza el cargue anterior: ${preview.actual.filas} filas de "${preview.actual.archivo || 'sin nombre'}", del ${fechaHora(preview.actual.cargado_en)}${preview.actual.cargado_por ? ` por ${preview.actual.cargado_por}` : ''}.`
                                    : 'Es el primer cargue de bajas.'}
                            </div>
                        </div>
                    )}

                    {paso === PASO.LISTO && resultado && (
                        <div className="ai-stack" style={{ textAlign: 'center', padding: '12px 0' }}>
                            <CheckCircle size={40} strokeWidth={1.5} style={{ color: 'var(--success)', margin: '0 auto' }} />
                            <p style={{ margin: 0, fontWeight: 600, color: 'var(--ink)' }}>Bajas cargadas</p>
                            <p className="ai-help" style={{ margin: 0 }}>
                                {resultado.filas} filas · {resultado.enlazadas} con ficha en RRHH
                                {resultado.fechas_retiro_rm > 0 && ` · ${resultado.fechas_retiro_rm} fechas de retiro en RM registradas`}
                                {resultado.sin_cedula > 0 && ` · ${resultado.sin_cedula} sin cédula omitidas`}
                            </p>
                        </div>
                    )}
                </div>

                <div className="ai-modal-foot">
                    {paso === PASO.SELECCION && (
                        <button type="button" className="ai-btn ai-btn--secondary" onClick={onClose} style={{ marginLeft: 'auto' }}>Cancelar</button>
                    )}
                    {paso === PASO.PREVIEW && (
                        <>
                            <button type="button" className="ai-btn ai-btn--secondary" onClick={reiniciar} disabled={cargando}>Elegir otro archivo</button>
                            <button type="button" className="ai-btn ai-btn--primary" onClick={confirmar} disabled={cargando || !preview?.total_filas} style={{ marginLeft: 'auto' }}>
                                {cargando ? 'Cargando…' : `Cargar ${preview?.total_filas || 0} filas`}
                            </button>
                        </>
                    )}
                    {paso === PASO.LISTO && (
                        <button type="button" className="ai-btn ai-btn--primary" onClick={onClose} style={{ marginLeft: 'auto' }}>Cerrar</button>
                    )}
                </div>
            </div>
        </div>
    );
};

export default CargueBajasModal;
