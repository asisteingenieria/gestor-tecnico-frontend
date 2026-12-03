import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, CalendarOff, ArrowLeftRight, Check, X, Plus, Search, ArrowRight, Clock3, CheckCircle2, XCircle, Inbox, Send, ListChecks, Download, Loader2 } from 'lucide-react';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { cambioTurnoService } from '../../services/api';
import { escucharAsistencia } from '../../utils/socketAsistencia';
import { avisarCambioContadores } from '../../utils/eventosAsistencia';
import { formatearFecha } from '../../utils/fecha';
import { nombrePropio } from '../../utils/formatoRRHH';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, PanelVista, Pastilla, CargandoVista, VistaVacia, COLOR_SOLICITUD, TONO } from '../ui';
import { TrazaSolicitud } from './TrazaSolicitud';
import { TIPO_NOVEDAD } from '../../utils/novedadAsistencia';
import { normalizarNombre } from '../../utils/catalogosRRHH';

// Novedades de asistencia: cambio de turno, intercambio y libre (asistencia.md §50, §51 y §86). Una pantalla,
// tres vistas:
// - quien pide: solo el coordinador, por su gente directa y por cualquiera de su centro de costo (backend §101); ve "Mis solicitudes". El agente no pide;
// - quien aprueba: el jefe de operaciones que gestiona al empleado; no pide.
//   "Por aprobar": aprueba —el horario se reemplaza solo; el libre deja el día como libre— o rechaza con motivo;
// - financiera (`financiera`): todas las solicitudes y su estado, solo lectura, con descarga en Excel. Workforce
//   (recursoshumanos §65) entra por esta misma vista.
// Cada tarjeta lleva la traza: cuándo se envió y cuándo y quién la resolvió. Se recarga sola con el aviso
// `asistencia:notificacion` del socket.

const ESTADO_LABEL = { pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Rechazada' };
const TIPO_LABEL = TIPO_NOVEDAD;
const ICONO_TIPO = { cambio_horario: CalendarClock, intercambio: ArrowLeftRight, libre: CalendarOff };

const hhmm = (h) => (h ? String(h).slice(0, 5) : '');
const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
// Días atrás que puede registrar el jefe que gestiona a la persona (backend DIAS_ATRAS_JEFE, §103).
const DIAS_ATRAS_JEFE = 7;
const restarDias = (iso, dias) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - dias);
    return d.toISOString().slice(0, 10);
};
const fmtDia = (f) => formatearFecha(f, { weekday: 'short', day: 'numeric', month: 'short' });
const fmtInstante = (v) => (v ? new Date(v).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const textoTurno = ({ es_descanso: descanso, hora_entrada: e, hora_salida: s, plantilla }) => {
    if (descanso) return 'Descanso';
    return `${plantilla ? `${plantilla} · ` : ''}${hhmm(e)}–${hhmm(s)}`;
};
const textoAnterior = (d) => (d.anterior_hora_entrada == null
    ? 'Sin horario'
    : textoTurno({ es_descanso: d.anterior_es_descanso, hora_entrada: d.anterior_hora_entrada, hora_salida: d.anterior_hora_salida, plantilla: d.anterior_plantilla }));

// ---------------------------------------------------------------------------------------------
// Tarjeta de una solicitud, con los días (antes → después) y, en la bandeja del jefe, sus acciones.
const TarjetaSolicitud = ({ s, conAcciones, onResuelta, onError }) => {
    const [accion, setAccion] = useState(null); // 'aprobar' | 'rechazar'
    const [texto, setTexto] = useState('');
    const [procesando, setProcesando] = useState(false);

    const confirmar = async () => {
        if (accion === 'rechazar' && !texto.trim()) return;
        setProcesando(true);
        try {
            if (accion === 'aprobar') await cambioTurnoService.aprobar(s.idsolicitud_cambio_turno, { comentario: texto.trim() || undefined });
            else await cambioTurnoService.rechazar(s.idsolicitud_cambio_turno, { motivo_rechazo: texto.trim() });
            setAccion(null);
            setTexto('');
            onResuelta(accion !== 'aprobar' ? 'Solicitud rechazada.' : s.tipo === 'libre' ? 'Libre aprobado: el día ya quedó libre en su horario.' : 'Solicitud aprobada: el horario ya quedó cambiado.');
        } catch (err) {
            onError(err.response?.data?.message || 'No se pudo resolver la solicitud');
        } finally {
            setProcesando(false);
        }
    };

    return (
        <PanelVista
            icono={ICONO_TIPO[s.tipo] || CalendarClock}
            titulo={`${TIPO_LABEL[s.tipo]} · #${s.idsolicitud_cambio_turno} · ${fmtInstante(s.creado_en)}`}
            extra={(
                <div className="ai-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <Pastilla color={COLOR_SOLICITUD[s.estado] || TONO.neutro} punto>{ESTADO_LABEL[s.estado] || s.estado}</Pastilla>
                    {conAcciones && s.estado === 'pendiente' && !accion && (
                        <>
                            <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => setAccion('rechazar')}><X size={14} strokeWidth={1.75} /> Rechazar</button>
                            <button type="button" className="ai-btn ai-btn--sm ai-btn--primary" onClick={() => setAccion('aprobar')}><Check size={14} strokeWidth={1.75} /> Aprobar</button>
                        </>
                    )}
                </div>
            )}
        >
        <div style={{ padding: 16 }}>

            <div className="ai-monitor-tabla-wrap" style={{ boxShadow: 'none', border: '1px solid var(--border)' }}>
                <table className="ai-monitor-tabla ai-monitor-tabla--simple">
                    <thead>
                        <tr><th>Empleado</th><th>Fecha</th><th>Turno actual</th><th aria-label="pasa a" /><th>Turno nuevo</th></tr>
                    </thead>
                    <tbody>
                        {s.dias.map((d) => (
                            <tr key={d.idsolicitud_cambio_turno_dia}>
                                <td style={{ fontWeight: 700 }}>{nombrePropio(d.empleado)}</td>
                                <td style={{ whiteSpace: 'nowrap' }}>{fmtDia(d.fecha)}</td>
                                <td className="ai-muted">{textoAnterior(d)}</td>
                                <td><ArrowRight size={14} strokeWidth={1.75} style={{ color: 'var(--ink-subtle)' }} /></td>
                                <td style={{ fontWeight: 600 }}>{s.tipo === 'libre' ? 'Libre' : textoTurno(d)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div style={{ marginTop: 10 }}><TrazaSolicitud s={s} /></div>

            {accion && (
                <div className="ai-stack" style={{ marginTop: 10, gap: 6 }}>
                    <label className="ai-label">
                        {accion === 'rechazar' ? <>Motivo del rechazo <em>*</em></> : 'Comentario (opcional)'}
                    </label>
                    <textarea
                        autoFocus className="ai-input" rows={2} style={{ height: 'auto', padding: '8px 12px' }}
                        value={texto} onChange={(e) => setTexto(e.target.value)}
                        placeholder={accion === 'rechazar' ? 'Explica por qué no se aprueba' : ''}
                    />
                    <div className="ai-row" style={{ gap: 6 }}>
                        <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => { setAccion(null); setTexto(''); }}>Cancelar</button>
                        <button
                            type="button"
                            className={`ai-btn ai-btn--sm ${accion === 'rechazar' ? 'ai-btn--danger' : 'ai-btn--primary'}`}
                            onClick={confirmar}
                            disabled={procesando || (accion === 'rechazar' && !texto.trim())}
                        >
                            {procesando ? 'Guardando…' : accion === 'rechazar' ? 'Confirmar rechazo' : 'Confirmar aprobación'}
                        </button>
                    </div>
                </div>
            )}
        </div>
        </PanelVista>
    );
};

// ---------------------------------------------------------------------------------------------
// Listado de su equipo, siempre a la vista, con un buscador por nombre o cédula que lo filtra (en el navegador).
const SelectorEmpleado = ({ empleados, valor, onCambiar, etiqueta, placeholder }) => {
    const [busqueda, setBusqueda] = useState('');
    const seleccionado = empleados.find((e) => e.users_company_id === valor) || null;
    const filtrados = useMemo(() => {
        const q = normalizarNombre(busqueda);
        if (!q) return empleados;
        return empleados.filter((e) => normalizarNombre(e.nombre).includes(q) || String(e.cedula).includes(q));
    }, [busqueda, empleados]);

    if (seleccionado) {
        return (
            <div className="ai-field">
                <label className="ai-label">{etiqueta} <em>*</em></label>
                <div className="ai-row" style={{ justifyContent: 'space-between', padding: '8px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                    <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{nombrePropio(seleccionado.nombre)}</div>
                        <div className="ai-muted" style={{ fontSize: 12 }}>
                            {[seleccionado.campania, seleccionado.centro_costo, seleccionado.cargo].filter(Boolean).join(' · ')}
                        </div>
                        <div style={{ fontSize: 12, marginTop: 2 }}>
                            {seleccionado.autoaprobada
                                ? <span style={{ color: 'var(--success)' }}>La gestionas tú: queda aprobada al enviarla y el horario cambia de una vez</span>
                                : seleccionado.gestor_id
                                ? <>La solicitud le llega a <strong>{nombrePropio(seleccionado.gestor)}</strong></>
                                : <span style={{ color: 'var(--danger)' }}>No hay en RRHH un jefe que apruebe esta solicitud: pide que lo asignen en la ficha</span>}
                        </div>
                    </div>
                    <button type="button" className="ai-icon-btn" onClick={() => { onCambiar(null); setBusqueda(''); }} aria-label="Cambiar empleado"><X size={16} strokeWidth={1.75} /></button>
                </div>
            </div>
        );
    }
    return (
        <div className="ai-field" style={{ position: 'relative' }}>
            <label className="ai-label">{etiqueta} <em>*</em></label>
            <div style={{ position: 'relative' }}>
                <Search size={14} strokeWidth={1.75} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-subtle)' }} />
                <input
                    className="ai-input" style={{ paddingLeft: 30 }} value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
                    placeholder={placeholder || 'Nombre o cédula'}
                />
            </div>
            <p className="ai-help" style={{ margin: '6px 0 0' }}>
                {busqueda.trim()
                    ? `${filtrados.length} de ${empleados.length} personas de tu equipo y tu centro de costo`
                    : `Tu equipo y tu centro de costo · ${empleados.length} ${empleados.length === 1 ? 'persona' : 'personas'}`}
            </p>
            {filtrados.length > 0 && (
                <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: 4, maxHeight: 260, overflowY: 'auto', background: 'var(--surface-100)' }}>
                    {filtrados.map((e) => (
                        <button
                            key={e.users_company_id} type="button" onClick={() => onCambiar(e.users_company_id)}
                            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', border: 0, borderBottom: '1px solid var(--border)', background: 'transparent', cursor: 'pointer', color: 'inherit', font: 'inherit' }}
                        >
                            <div style={{ fontSize: 13, fontWeight: 600 }}>{nombrePropio(e.nombre)}</div>
                            <div className="ai-muted" style={{ fontSize: 12 }}>{[e.cedula, e.cargo, e.campania, e.centro_costo].filter(Boolean).join(' · ')}</div>
                        </button>
                    ))}
                </div>
            )}
            {empleados.length === 0 && <p className="ai-help">No tienes personas a cargo ni compañeros en tu centro de costo en RRHH.</p>}
            {empleados.length > 0 && filtrados.length === 0 && <p className="ai-help">Nadie de tu equipo ni de tu centro de costo coincide con la búsqueda.</p>}
        </div>
    );
};

// ---------------------------------------------------------------------------------------------
const FORM_VACIO = { tipo: 'cambio_horario', empleado: null, empleado2: null, desde: '', hasta: '', fecha: '', modo: 'plantilla', plantillaId: '', entrada: '', salida: '', almuerzo: '60', motivo: '' };

const ModalSolicitud = ({ onCerrar, onEnviada }) => {
    const [empleados, setEmpleados] = useState(null);
    const [form, setForm] = useState(() => ({ ...FORM_VACIO, desde: hoyBogota(), hasta: hoyBogota(), fecha: hoyBogota() }));
    const [plantillas, setPlantillas] = useState([]);
    const [actuales, setActuales] = useState([]);
    const [error, setError] = useState(null);
    const [enviando, setEnviando] = useState(false);
    const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
    const hoy = hoyBogota();

    useEffect(() => {
        cambioTurnoService.getEmpleados()
            .then(({ data }) => setEmpleados(data))
            .catch((err) => { setEmpleados([]); setError(err.response?.data?.message || 'No se pudo cargar la lista de empleados'); });
    }, []);

    const emp1 = empleados?.find((e) => e.users_company_id === form.empleado) || null;
    // El jefe que gestiona a la persona registra también de los últimos días (queda aprobada y el día se recalcula, §103).
    const minimaFecha = emp1?.autoaprobada ? restarDias(hoy, DIAS_ATRAS_JEFE) : hoy;
    // Los dos son de su equipo: el segundo puede ser cualquiera menos el primero.
    const candidatos2 = useMemo(
        // Si el primero lo gestiona él (§102), el segundo también; si no, ninguno de los suyos: un intercambio va completo
        // a un solo aprobador.
        () => (empleados || []).filter((e) => emp1 && e.users_company_id !== emp1.users_company_id && Boolean(e.autoaprobada) === Boolean(emp1.autoaprobada)),
        [empleados, emp1]
    );

    // Las plantillas del jefe que pide (las suyas).
    useEffect(() => {
        setPlantillas([]);
        if (!form.empleado || form.tipo !== 'cambio_horario') return;
        cambioTurnoService.getPlantillas(form.empleado).then(({ data }) => setPlantillas(data)).catch(() => setPlantillas([]));
    }, [form.empleado, form.tipo]);

    // Turno actual de los días que cambian, para ver el antes y el después antes de enviar.
    const ids = form.tipo === 'intercambio' ? [form.empleado, form.empleado2].filter(Boolean) : [form.empleado].filter(Boolean);
    const desde = form.tipo === 'intercambio' ? form.fecha : form.desde;
    const hasta = form.tipo === 'intercambio' ? form.fecha : (form.hasta || form.desde);
    const claveActuales = `${ids.join(',')}|${desde}|${hasta}`;
    useEffect(() => {
        setActuales([]);
        if (ids.length === 0 || !desde || !hasta || hasta < desde) return;
        cambioTurnoService.getHorarios(ids, desde, hasta).then(({ data }) => setActuales(data)).catch(() => setActuales([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [claveActuales]);

    const turnoDe = (uc, fecha) => actuales.find((h) => h.users_company_id === uc && h.fecha === fecha);
    const plantilla = plantillas.find((p) => String(p.idhorario_plantilla) === String(form.plantillaId));

    const enviar = async (e) => {
        e.preventDefault();
        setError(null);
        const base = { tipo: form.tipo, motivo: form.motivo.trim(), empleado_id: form.empleado };
        let datos;
        if (form.tipo === 'intercambio') {
            datos = { ...base, empleado2_id: form.empleado2, fecha: form.fecha };
        } else if (form.tipo === 'libre') {
            datos = { ...base, desde: form.desde, hasta: form.hasta || form.desde };
        } else {
            datos = { ...base, desde: form.desde, hasta: form.hasta || form.desde };
            if (form.modo === 'descanso') datos.es_descanso = true;
            else if (form.modo === 'plantilla') datos.plantilla_id = Number(form.plantillaId);
            else Object.assign(datos, { hora_entrada: form.entrada, hora_salida: form.salida, minutos_almuerzo: Number(form.almuerzo) || 0 });
        }
        setEnviando(true);
        try {
            const { data } = await cambioTurnoService.solicitar(datos);
            onEnviada(emp1?.gestor, Boolean(data?.autoaprobada));
        } catch (err) {
            const msg = err.response?.data?.message || 'No se pudo enviar la solicitud';
            const detalles = err.response?.data?.detalles;
            setError(Array.isArray(detalles) ? `${msg}: ${detalles.join(', ')}` : msg);
        } finally {
            setEnviando(false);
        }
    };

    const nuevoValido = form.modo === 'descanso' || (form.modo === 'plantilla' ? Boolean(form.plantillaId) : Boolean(form.entrada && form.salida && form.salida > form.entrada));
    const rangoValido = Boolean(form.desde && (!form.hasta || form.hasta >= form.desde));
    const valido = Boolean(form.motivo.trim() && (emp1?.gestor_id || emp1?.autoaprobada)) && (form.tipo === 'intercambio'
        ? Boolean(form.empleado2 && form.fecha)
        : rangoValido && (form.tipo === 'libre' || nuevoValido));

    // Fechas del rango (para la vista previa del cambio de horario), como mucho 31.
    const fechasRango = useMemo(() => {
        if (form.tipo === 'intercambio' || !desde || !hasta || hasta < desde) return [];
        const lista = [];
        for (let d = new Date(`${desde}T00:00:00Z`); d <= new Date(`${hasta}T00:00:00Z`) && lista.length < 31; d.setUTCDate(d.getUTCDate() + 1)) {
            lista.push(d.toISOString().slice(0, 10));
        }
        return lista;
    }, [form.tipo, desde, hasta]);

    const textoNuevo = form.tipo === 'libre' ? 'Libre' : form.modo === 'descanso'
        ? 'Descanso'
        : form.modo === 'plantilla'
            ? (plantilla ? textoTurno(plantilla) : '—')
            : (form.entrada && form.salida ? `${form.entrada}–${form.salida}` : '—');

    return (
        <div className="ai-overlay" onClick={onCerrar}>
            <div className="ai-modal" onClick={(e) => e.stopPropagation()}>
                <div className="ai-modal-head">
                    <span className="ai-modal-icon"><CalendarClock size={20} strokeWidth={1.75} /></span>
                    <div><h3 className="ai-modal-title">Nueva novedad de asistencia</h3><p className="ai-modal-sub">Cambio de turno o libre de alguien de tu equipo o tu centro de costo · le llega a su jefe de operaciones; si la persona la gestionas tú, queda aprobada</p></div>
                    <button type="button" className="ai-icon-btn" onClick={onCerrar} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                </div>
                <form onSubmit={enviar}>
                    <div className="ai-modal-body ai-stack" style={{ maxHeight: '68vh', overflowY: 'auto' }}>
                        <div className="ai-seg" style={{ alignSelf: 'flex-start' }}>
                            {[['cambio_horario', 'Cambio de turno'], ['libre', 'Libre'], ['intercambio', 'Intercambio entre dos']].map(([valor, texto]) => (
                                <span key={valor} className={form.tipo === valor ? 'is-active' : ''} style={{ cursor: 'pointer' }}
                                    onClick={() => setForm((f) => ({ ...f, tipo: valor, empleado2: null }))}>{texto}</span>
                            ))}
                        </div>

                        {!empleados ? <p className="ai-help">Cargando empleados…</p> : (
                            <SelectorEmpleado
                                empleados={empleados} valor={form.empleado} etiqueta={form.tipo === 'intercambio' ? 'Primer empleado' : 'Empleado'}
                                onCambiar={(id) => setForm((f) => ({ ...f, empleado: id, empleado2: null, plantillaId: '' }))}
                            />
                        )}

                        {form.tipo === 'intercambio' && emp1 && (
                            <SelectorEmpleado
                                empleados={candidatos2} valor={form.empleado2} etiqueta="Segundo empleado"
                                onCambiar={(id) => set('empleado2', id)}
                            />
                        )}

                        {form.tipo === 'intercambio' ? (
                            <div className="ai-field">
                                <label className="ai-label">Fecha <em>*</em></label>
                                <input type="date" required min={minimaFecha} className="ai-input" value={form.fecha} onChange={(e) => set('fecha', e.target.value)} />
                            </div>
                        ) : (
                            <>
                                <div className="ai-form-grid">
                                    <div className="ai-field">
                                        <label className="ai-label">Desde <em>*</em></label>
                                        <input type="date" required min={minimaFecha} className="ai-input" value={form.desde}
                                            onChange={(e) => setForm((f) => ({ ...f, desde: e.target.value, hasta: f.hasta && f.hasta < e.target.value ? e.target.value : f.hasta }))} />
                                    </div>
                                    <div className="ai-field">
                                        <label className="ai-label">Hasta</label>
                                        <input type="date" min={form.desde || minimaFecha} className="ai-input" value={form.hasta} onChange={(e) => set('hasta', e.target.value)} />
                                    </div>
                                </div>
                                {form.tipo === 'libre' && (
                                    <p className="ai-help">Día(s) libre(s) completo(s). Al aprobarse, el día queda libre en su horario: no cuenta como ausencia ni llegada tarde. Los días que ya son de descanso no se piden.</p>
                                )}
                                {form.tipo === 'cambio_horario' && (
                                <div className="ai-field">
                                    <label className="ai-label">Turno nuevo <em>*</em></label>
                                    <div className="ai-seg" style={{ alignSelf: 'flex-start', marginBottom: 8 }}>
                                        {[['plantilla', 'Plantillas'], ['horas', 'Horas'], ['descanso', 'Descanso']].map(([valor, texto]) => (
                                            <span key={valor} className={form.modo === valor ? 'is-active' : ''} style={{ cursor: 'pointer' }} onClick={() => set('modo', valor)}>{texto}</span>
                                        ))}
                                    </div>
                                    {form.modo === 'plantilla' && (
                                        form.empleado && plantillas.length === 0
                                            ? <p className="ai-help">No hay plantillas: indica las horas.</p>
                                            : (
                                                <select className="ai-input" value={form.plantillaId} onChange={(e) => set('plantillaId', e.target.value)} disabled={!form.empleado}>
                                                    <option value="">{form.empleado ? 'Selecciona una plantilla' : 'Primero elige el empleado'}</option>
                                                    {plantillas.map((p) => (
                                                        <option key={p.idhorario_plantilla} value={p.idhorario_plantilla}>
                                                            {p.nombre} · {hhmm(p.hora_entrada)}–{hhmm(p.hora_salida)}{p.centro_costo ? ` (${p.centro_costo})` : ''}
                                                        </option>
                                                    ))}
                                                </select>
                                            )
                                    )}
                                    {form.modo === 'horas' && (
                                        <div className="ai-form-grid">
                                            <input type="time" className="ai-input" aria-label="Hora de entrada" value={form.entrada} onChange={(e) => set('entrada', e.target.value)} />
                                            <input type="time" className="ai-input" aria-label="Hora de salida" value={form.salida} onChange={(e) => set('salida', e.target.value)} />
                                            <input type="number" min="0" className="ai-input" aria-label="Minutos de almuerzo" placeholder="Almuerzo (min)" value={form.almuerzo} onChange={(e) => set('almuerzo', e.target.value)} />
                                        </div>
                                    )}
                                    {form.modo === 'horas' && form.entrada && form.salida && form.salida <= form.entrada && (
                                        <p className="ai-help is-error">La salida debe ser después de la entrada (no se manejan turnos que cruzan la medianoche).</p>
                                    )}
                                </div>
                                )}
                            </>
                        )}

                        {/* Vista previa: turno actual → turno nuevo */}
                        {form.tipo !== 'intercambio' && emp1 && fechasRango.length > 0 && (
                            <div className="ai-field">
                                <label className="ai-label">Así quedaría</label>
                                <table className="ai-table" style={{ fontSize: 13 }}>
                                    <tbody>
                                        {fechasRango.map((f) => {
                                            const actual = turnoDe(emp1.users_company_id, f);
                                            return (
                                                <tr key={f}>
                                                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDia(f)}</td>
                                                    <td className="ai-muted">{actual ? textoTurno(actual) : 'Sin horario'}</td>
                                                    <td><ArrowRight size={14} strokeWidth={1.75} style={{ color: 'var(--ink-subtle)' }} /></td>
                                                    <td style={{ fontWeight: 600 }}>{form.tipo === 'libre' && actual?.es_descanso ? 'Ya es descanso (no se pide)' : textoNuevo}</td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        {form.tipo === 'intercambio' && emp1 && form.empleado2 && form.fecha && (() => {
                            const emp2 = candidatos2.find((e) => e.users_company_id === form.empleado2);
                            const t1 = turnoDe(emp1.users_company_id, form.fecha);
                            const t2 = turnoDe(form.empleado2, form.fecha);
                            return (
                                <div className="ai-field">
                                    <label className="ai-label">Así quedaría el {fmtDia(form.fecha)}</label>
                                    <table className="ai-table" style={{ fontSize: 13 }}>
                                        <tbody>
                                            <tr><td>{nombrePropio(emp1.nombre)}</td><td className="ai-muted">{t1 ? textoTurno(t1) : 'Sin horario'}</td><td><ArrowRight size={14} /></td><td style={{ fontWeight: 600 }}>{t2 ? textoTurno(t2) : 'Sin horario'}</td></tr>
                                            <tr><td>{nombrePropio(emp2?.nombre)}</td><td className="ai-muted">{t2 ? textoTurno(t2) : 'Sin horario'}</td><td><ArrowRight size={14} /></td><td style={{ fontWeight: 600 }}>{t1 ? textoTurno(t1) : 'Sin horario'}</td></tr>
                                        </tbody>
                                    </table>
                                    {(!t1 || !t2) && <p className="ai-help is-error">Los dos deben tener turno asignado ese día para intercambiarlo.</p>}
                                </div>
                            );
                        })()}

                        <div className="ai-field">
                            <label className="ai-label">Motivo <em>*</em></label>
                            <textarea required className="ai-input" rows={3} style={{ height: 'auto', padding: '10px 12px' }}
                                value={form.motivo} onChange={(e) => set('motivo', e.target.value)} placeholder={form.tipo === 'libre' ? 'Por qué se necesita el libre' : 'Por qué se necesita el cambio'} />
                        </div>
                        {error && <p className="ai-help is-error">{error}</p>}
                    </div>
                    <div className="ai-modal-foot">
                        <button type="button" className="ai-btn ai-btn--secondary" onClick={onCerrar}>Cancelar</button>
                        <button type="submit" className="ai-btn ai-btn--primary" disabled={enviando || !valido}>{enviando ? 'Enviando…' : emp1?.autoaprobada ? 'Registrar y aprobar' : 'Enviar solicitud'}</button>
                    </div>
                </form>
            </div>
        </div>
    );
};

// ---------------------------------------------------------------------------------------------
const CambiosTurno = ({ financiera = false }) => {
    const [permisos, setPermisos] = useState(financiera ? { puede_solicitar: false, puede_aprobar: false } : null);
    const [tab, setTab] = useState(financiera ? 'todas' : null);
    const [bandeja, setBandeja] = useState([]);
    const [mias, setMias] = useState([]);
    const [todas, setTodas] = useState([]);
    const [filtro, setFiltro] = useState(financiera ? '' : 'pendiente');
    const [busqueda, setBusqueda] = useState('');
    const [tipo, setTipo] = useState('');
    const [loading, setLoading] = useState(true);
    const [mensaje, setMensaje] = useState(null);
    const [aviso, setAviso] = useState(null);
    const [modal, setModal] = useState(false);
    const [descargando, setDescargando] = useState(false);

    // Excel de todas las solicitudes (una fila por empleado y día) con el estado elegido en los mosaicos.
    const descargarExcel = async () => {
        setDescargando(true);
        setMensaje(null);
        try {
            const response = await cambioTurnoService.exportarTodas(filtro ? { estado: filtro } : {});
            guardarRespuesta(response, 'novedades_asistencia.xlsx');
        } catch (err) {
            setMensaje(await mensajeDeErrorBlob(err, 'No se pudo descargar el Excel'));
        } finally {
            setDescargando(false);
        }
    };

    const cargar = useCallback(async () => {
        try {
            if (financiera) {
                const { data } = await cambioTurnoService.getTodas();
                setTodas(data);
                return;
            }
            const { data: p } = await cambioTurnoService.getPermisos();
            setPermisos(p);
            const aprueba = p.puede_aprobar || p.puede_aprobar_novedades;
            setTab((t) => t || (aprueba ? 'bandeja' : 'mias'));
            const [b, m] = await Promise.all([
                aprueba ? cambioTurnoService.getBandeja() : Promise.resolve({ data: [] }),
                p.puede_solicitar ? cambioTurnoService.getMias() : Promise.resolve({ data: [] })
            ]);
            setBandeja(b.data);
            setMias(m.data);
        } catch (err) {
            setMensaje(err.response?.data?.message || 'No se pudieron cargar las solicitudes');
        } finally {
            setLoading(false);
        }
    }, [financiera]);

    useEffect(() => { cargar(); }, [cargar]);
    useEffect(() => escucharAsistencia('asistencia:notificacion', cargar), [cargar]);

    const fuente = tab === 'bandeja' ? bandeja : tab === 'mias' ? mias : todas;
    const visibles = useMemo(() => {
        const q = normalizarNombre(busqueda);
        return fuente.filter((s) => (!filtro || s.estado === filtro) && (!tipo || s.tipo === tipo) && (!q || [s.solicitante, s.aprobador, ...s.dias.map((d) => d.empleado)]
            .some((n) => normalizarNombre(n).includes(q))));
    }, [fuente, filtro, tipo, busqueda]);

    const resuelta = async (texto) => {
        setMensaje(null);
        setAviso(texto);
        await cargar();
        avisarCambioContadores();
    };

    if (loading) return <div className="ai-content"><CargandoVista /></div>;

    const tabs = [
        ...(permisos?.puede_aprobar || permisos?.puede_aprobar_novedades ? [{ id: 'bandeja', label: 'Por aprobar', icono: Inbox, count: bandeja.filter((s) => s.estado === 'pendiente').length }] : []),
        ...(permisos?.puede_solicitar ? [{ id: 'mias', label: 'Mis solicitudes', icono: Send, count: mias.filter((s) => s.estado === 'pendiente').length }] : [])
    ];
    const cuenta = (e) => fuente.filter((s) => s.estado === e).length;
    const filtrarEstado = (e) => setFiltro((actual) => (actual === e ? '' : e));

    return (
        <div className="ai-content">
            <EncabezadoVista
                icono={CalendarClock}
                titulo="Novedades de asistencia"
                subtitulo={financiera
                    ? 'Cambios de turno y libres: quién los pidió, cuándo y la respuesta de su jefe'
                    : 'Cambio de turno y libre · los pide el coordinador y los aprueba el jefe de operaciones; los que sube el jefe quedan aprobados'}
            >
                {financiera && (
                    <button type="button" className="ai-monitor-btn" onClick={descargarExcel} disabled={descargando}
                        title="Excel con todas las solicitudes del estado elegido, una fila por empleado y día">
                        {descargando ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} strokeWidth={2} />}
                        {descargando ? 'Descargando…' : 'Descargar Excel'}
                    </button>
                )}
                {permisos?.puede_solicitar && (
                    <button type="button" className="ai-monitor-btn" onClick={() => { setAviso(null); setModal(true); }}>
                        <Plus size={15} strokeWidth={2} /> Nueva novedad
                    </button>
                )}
            </EncabezadoVista>

            {mensaje && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{mensaje}</p>}
            {aviso && (
                <div className="ai-row" role="status" style={{ background: 'var(--success-soft)', color: 'var(--success)', padding: '10px 14px', borderRadius: 'var(--radius-md)', marginBottom: 14 }}>
                    <Check size={16} strokeWidth={1.75} /><span style={{ fontSize: 13 }}>{aviso}</span>
                </div>
            )}

            {!financiera && tabs.length === 0 ? (
                <VistaVacia icono={CalendarClock}>Las novedades de asistencia las piden los coordinadores por su gente y las aprueba el jefe de operaciones.</VistaVacia>
            ) : (
                <>
                    {/* Cada mosaico filtra por su estado; "Todas" quita el filtro. */}
                    <Mosaicos>
                        <Mosaico color={TONO.info} icono={ListChecks} valor={fuente.length} label="Todas" activo={!filtro} onClick={() => setFiltro('')} title="Ver todas" />
                        <Mosaico color={COLOR_SOLICITUD.pendiente} icono={Clock3} valor={cuenta('pendiente')} label="Pendientes" activo={filtro === 'pendiente'} onClick={() => filtrarEstado('pendiente')} />
                        <Mosaico color={COLOR_SOLICITUD.aprobada} icono={CheckCircle2} valor={cuenta('aprobada')} label="Aprobadas" activo={filtro === 'aprobada'} onClick={() => filtrarEstado('aprobada')} />
                        <Mosaico color={COLOR_SOLICITUD.rechazada} icono={XCircle} valor={cuenta('rechazada')} label="Rechazadas" activo={filtro === 'rechazada'} onClick={() => filtrarEstado('rechazada')} />
                    </Mosaicos>

                    <BarraFiltros>
                        <CampoBusqueda value={busqueda} onChange={setBusqueda} placeholder="Buscar por nombre..." />
                        <select className="ai-input ai-monitor-select" value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo de novedad">
                            <option value="">Todos los tipos</option>
                            {Object.entries(TIPO_LABEL).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
                        </select>
                        {tabs.length > 1 && (
                            <div className="ai-seg" role="tablist" aria-label="Bandeja">
                                {tabs.map((t) => (
                                    <span key={t.id} role="tab" tabIndex={0} aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : ''}
                                        style={{ cursor: 'pointer' }} onClick={() => setTab(t.id)}
                                        onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') setTab(t.id); }}>
                                        <t.icono size={14} strokeWidth={1.9} /> {t.label} <span className="ai-count">{t.count}</span>
                                    </span>
                                ))}
                            </div>
                        )}
                    </BarraFiltros>

                    {visibles.length === 0 ? (
                        <VistaVacia icono={CalendarClock}>No hay solicitudes con este filtro.</VistaVacia>
                    ) : (
                        <div>
                            {visibles.map((s) => (
                                <TarjetaSolicitud key={s.idsolicitud_cambio_turno} s={s} conAcciones={tab === 'bandeja'} onResuelta={resuelta} onError={(m) => { setAviso(null); setMensaje(m); }} />
                            ))}
                        </div>
                    )}
                </>
            )}

            {modal && (
                <ModalSolicitud
                    onCerrar={() => setModal(false)}
                    onEnviada={async (aprobador, autoaprobada) => {
                        setModal(false);
                        setTab('mias');
                        setFiltro('');
                        setAviso(autoaprobada
                            ? 'Novedad registrada y aprobada: el horario ya quedó cambiado.'
                            : `Solicitud enviada${aprobador ? ` a ${nombrePropio(aprobador)}` : ''}. Te avisaremos cuando la responda.`);
                        await cargar();
                    }}
                />
            )}
        </div>
    );
};

export default CambiosTurno;
