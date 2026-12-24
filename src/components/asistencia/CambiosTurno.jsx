import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, CalendarOff, ArrowLeftRight, Check, X, Plus, Search, ArrowRight, Clock3, CheckCircle2, XCircle, Inbox, Send, ListChecks, Download, Loader2, Building2, Users } from 'lucide-react';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { cambioTurnoService, asistenciaService } from '../../services/api';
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
// - el director (backend §176): ve toda la traza de su árbol en "Todo mi equipo", aprueba o rechaza ahí las pendientes de sus jefes (§177) y lo que registra queda aprobado;
// - financiera (`financiera`): todas las solicitudes y su estado, solo lectura, con descarga en Excel. Workforce
//   (recursoshumanos §65) entra por esta misma vista.
// Cada tarjeta lleva la traza: cuándo se envió y cuándo y quién la resolvió. Se recarga sola con el aviso
// `asistencia:notificacion` del socket.

const ESTADO_LABEL = { pendiente: 'Pendiente', aprobada: 'Aprobada', rechazada: 'Rechazada' };
const TIPO_LABEL = TIPO_NOVEDAD;
const ICONO_TIPO = { cambio_horario: CalendarClock, intercambio: ArrowLeftRight, libre: CalendarOff };

const hhmm = (h) => (h ? String(h).slice(0, 5) : '');
const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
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
                                ? <span style={{ color: 'var(--success)' }}>{seleccionado.jefe ? `La gestiona ${nombrePropio(seleccionado.jefe)}, pero la registras tú` : 'La gestionas tú'}: queda aprobada al enviarla y el horario cambia de una vez</span>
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
// Varias personas a la vez para cambio de turno y libre (§144): casillas, buscador por nombre, cédula, cargo o centro de
// costo y "Seleccionar los N" para marcar de una vez a los que muestra la búsqueda.
const SelectorVarios = ({ empleados, valor, onCambiar }) => {
    const [busqueda, setBusqueda] = useState('');
    const marcados = useMemo(() => new Set(valor), [valor]);
    const filtrados = useMemo(() => {
        const q = normalizarNombre(busqueda);
        if (!q) return empleados;
        return empleados.filter((e) => [e.nombre, e.cargo, e.centro_costo, e.campania].some((t) => normalizarNombre(t).includes(q)) || String(e.cedula).includes(q));
    }, [busqueda, empleados]);
    const alternar = (id) => onCambiar(marcados.has(id) ? valor.filter((v) => v !== id) : [...valor, id]);
    const todosFiltrados = filtrados.length > 0 && filtrados.every((e) => marcados.has(e.users_company_id));
    const marcarFiltrados = () => {
        const ids = filtrados.map((e) => e.users_company_id);
        onCambiar(todosFiltrados ? valor.filter((v) => !ids.includes(v)) : [...new Set([...valor, ...ids])]);
    };
    const elegidos = empleados.filter((e) => marcados.has(e.users_company_id));
    const aprobadores = [...new Set(elegidos.filter((e) => !e.autoaprobada && e.gestor_id).map((e) => nombrePropio(e.gestor)))];
    const sinJefe = elegidos.filter((e) => !e.autoaprobada && !e.gestor_id);
    const propias = elegidos.filter((e) => e.autoaprobada).length;

    return (
        <div className="ai-field">
            <label className="ai-label">Empleados <em>*</em></label>
            <div className="ai-row" style={{ gap: 8 }}>
                <div style={{ position: 'relative', flex: 1 }}>
                    <Search size={14} strokeWidth={1.75} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-subtle)' }} />
                    <input className="ai-input" style={{ paddingLeft: 30 }} value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
                        placeholder="Nombre, cédula, cargo o centro de costo" />
                </div>
                <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={marcarFiltrados} disabled={filtrados.length === 0}>
                    {todosFiltrados ? `Quitar los ${filtrados.length}` : `Seleccionar ${busqueda.trim() ? 'los' : 'todos los'} ${filtrados.length}`}
                </button>
            </div>
            <p className="ai-help" style={{ margin: '6px 0 0' }}>
                <strong>{valor.length} {valor.length === 1 ? 'persona elegida' : 'personas elegidas'}</strong>
                {' · '}{busqueda.trim() ? `${filtrados.length} de ${empleados.length} coinciden` : `tu equipo y tu centro de costo · ${empleados.length} personas`}
                {valor.length > 0 && <> · <button type="button" className="ai-link" style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', color: 'var(--accent)', font: 'inherit' }} onClick={() => onCambiar([])}>quitar todas</button></>}
            </p>
            {filtrados.length > 0 && (
                <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: 4, maxHeight: 260, overflowY: 'auto', background: 'var(--surface-100)' }}>
                    {filtrados.map((e) => (
                        <label key={e.users_company_id}
                            style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '7px 12px', borderBottom: '1px solid var(--border)', cursor: 'pointer', background: marcados.has(e.users_company_id) ? 'var(--accent-soft, rgba(37,99,235,.08))' : 'transparent' }}>
                            <input type="checkbox" checked={marcados.has(e.users_company_id)} onChange={() => alternar(e.users_company_id)} />
                            <span>
                                <span style={{ display: 'block', fontSize: 13, fontWeight: 600 }}>{nombrePropio(e.nombre)}</span>
                                <span className="ai-muted" style={{ display: 'block', fontSize: 12 }}>{[e.cedula, e.cargo, e.centro_costo].filter(Boolean).join(' · ')}</span>
                            </span>
                        </label>
                    ))}
                </div>
            )}
            {empleados.length === 0 && <p className="ai-help">No tienes personas a cargo ni compañeros en tu centro de costo en RRHH.</p>}
            {empleados.length > 0 && filtrados.length === 0 && <p className="ai-help">Nadie de tu equipo ni de tu centro de costo coincide con la búsqueda.</p>}
            {valor.length > 0 && (
                <p className="ai-help" style={{ margin: '6px 0 0' }}>
                    {aprobadores.length > 0 && <>Le llega a <strong>{aprobadores.join(', ')}</strong> para aprobar. </>}
                    {propias > 0 && <span style={{ color: 'var(--success)' }}>{propias === elegidos.length ? 'Quedan aprobadas al enviarlas y los horarios cambian de una vez. ' : `${propias} quedan aprobadas al enviarlas. `}</span>}
                    {sinJefe.length > 0 && <span style={{ color: 'var(--danger)' }}>{sinJefe.map((e) => nombrePropio(e.nombre)).join(', ')} no {sinJefe.length === 1 ? 'tiene' : 'tienen'} en RRHH un jefe que apruebe: quítalos o pide que lo asignen.</span>}
                </p>
            )}
        </div>
    );
};

// ---------------------------------------------------------------------------------------------
// Varias personas, cada una con lo general o con lo suyo (§145): cambio de turno con su propio horario y fechas, libre
// con sus propios días e intercambio con varias parejas, cada una con su fecha.
const TURNO_VACIO = { modo: 'plantilla', plantillaId: '', entrada: '', salida: '', almuerzo: '60' };
const FORM_VACIO = { tipo: 'cambio_horario', empleado: null, varios: [], empleado2: null, desde: '', hasta: '', fecha: '', ...TURNO_VACIO, motivo: '' };

const turnoValido = (t) => t.modo === 'descanso' || (t.modo === 'plantilla' ? Boolean(t.plantillaId) : Boolean(t.entrada && t.salida && t.salida > t.entrada));
const rangoValido = (desde, hasta) => Boolean(desde && (!hasta || hasta >= desde));
const fechasEntre = (desde, hasta) => {
    if (!desde || !hasta || hasta < desde) return [];
    const lista = [];
    for (let d = new Date(`${desde}T00:00:00Z`); d <= new Date(`${hasta}T00:00:00Z`) && lista.length < 31; d.setUTCDate(d.getUTCDate() + 1)) {
        lista.push(d.toISOString().slice(0, 10));
    }
    return lista;
};
const textoRango = (desde, hasta) => (!hasta || hasta === desde ? fmtDia(desde) : `${fmtDia(desde)} → ${fmtDia(hasta)}`);

// Turno nuevo: plantilla, horas o descanso.
const EditorTurno = ({ turno, onCambiar, plantillas, habilitado, compacto = false }) => {
    const set = (campo, valor) => onCambiar({ ...turno, [campo]: valor });
    return (
        <div className="ai-stack" style={{ gap: 6 }}>
            <div className="ai-seg" style={{ alignSelf: 'flex-start' }}>
                {[['plantilla', 'Plantillas'], ['horas', 'Horas'], ['descanso', 'Descanso']].map(([valor, texto]) => (
                    <span key={valor} className={turno.modo === valor ? 'is-active' : ''} style={{ cursor: 'pointer' }} onClick={() => set('modo', valor)}>{texto}</span>
                ))}
            </div>
            {turno.modo === 'plantilla' && (
                habilitado && plantillas.length === 0
                    ? <p className="ai-help">No hay plantillas: indica las horas.</p>
                    : (
                        <select className="ai-input" value={turno.plantillaId} onChange={(e) => set('plantillaId', e.target.value)} disabled={!habilitado}>
                            <option value="">{habilitado ? 'Selecciona una plantilla' : 'Primero elige el empleado'}</option>
                            {plantillas.map((p) => (
                                <option key={p.idhorario_plantilla} value={p.idhorario_plantilla}>
                                    {p.nombre} · {hhmm(p.hora_entrada)}–{hhmm(p.hora_salida)}{p.centro_costo ? ` (${p.centro_costo})` : ''}
                                </option>
                            ))}
                        </select>
                    )
            )}
            {turno.modo === 'horas' && (
                <div className="ai-form-grid" style={compacto ? { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' } : undefined}>
                    <input type="time" className="ai-input" aria-label="Hora de entrada" value={turno.entrada} onChange={(e) => set('entrada', e.target.value)} />
                    <input type="time" className="ai-input" aria-label="Hora de salida" value={turno.salida} onChange={(e) => set('salida', e.target.value)} />
                    <input type="number" min="0" className="ai-input" aria-label="Minutos de almuerzo" placeholder="Almuerzo (min)" value={turno.almuerzo} onChange={(e) => set('almuerzo', e.target.value)} />
                </div>
            )}
            {turno.modo === 'horas' && turno.entrada && turno.salida && turno.salida <= turno.entrada && (
                <p className="ai-help is-error">La salida debe ser después de la entrada (no se manejan turnos que cruzan la medianoche).</p>
            )}
        </div>
    );
};

const ModalSolicitud = ({ onCerrar, onEnviada }) => {
    const [empleados, setEmpleados] = useState(null);
    const [form, setForm] = useState(() => ({ ...FORM_VACIO, desde: hoyBogota(), hasta: hoyBogota(), fecha: hoyBogota() }));
    // Lo propio de cada persona (fechas y turno) cuando no usa lo general: { [id]: { desde, hasta, modo, … } }.
    const [propios, setPropios] = useState({});
    // Parejas del intercambio ya agregadas a la lista: [{ a, b, fecha }].
    const [pares, setPares] = useState([]);
    const [plantillas, setPlantillas] = useState([]);
    const [actuales, setActuales] = useState([]);
    const [error, setError] = useState(null);
    const [enviando, setEnviando] = useState(false);
    const set = (campo, valor) => setForm((f) => ({ ...f, [campo]: valor }));
    const hoy = hoyBogota();
    const intercambio = form.tipo === 'intercambio';

    useEffect(() => {
        cambioTurnoService.getEmpleados()
            .then(({ data }) => setEmpleados(data))
            .catch((err) => { setEmpleados([]); setError(err.response?.data?.message || 'No se pudo cargar la lista de empleados'); });
    }, []);

    const porId = useMemo(() => new Map((empleados || []).map((e) => [e.users_company_id, e])), [empleados]);
    const elegidos = intercambio ? [] : form.varios.map((id) => porId.get(id)).filter(Boolean);
    const emp1 = intercambio ? (porId.get(form.empleado) || null) : (elegidos[0] || null);
    const primerId = emp1?.users_company_id ?? null;
    // El segundo de la pareja: del mismo aprobador que el primero (un intercambio va completo a un solo jefe).
    const candidatos2 = useMemo(
        () => (empleados || []).filter((e) => emp1 && e.users_company_id !== emp1.users_company_id && Boolean(e.autoaprobada) === Boolean(emp1.autoaprobada)),
        [empleados, emp1]
    );

    // Las plantillas de quien pide y del jefe de la primera persona.
    useEffect(() => {
        setPlantillas([]);
        if (!primerId || form.tipo !== 'cambio_horario') return;
        cambioTurnoService.getPlantillas(primerId).then(({ data }) => setPlantillas(data)).catch(() => setPlantillas([]));
    }, [primerId, form.tipo]);

    const turnoGeneral = { modo: form.modo, plantillaId: form.plantillaId, entrada: form.entrada, salida: form.salida, almuerzo: form.almuerzo };

    // Los casos que se envían: uno por persona (con lo general o lo suyo) o uno por pareja.
    const parBorrador = intercambio && form.empleado && form.empleado2 ? { a: form.empleado, b: form.empleado2, fecha: form.fecha } : null;
    const casos = intercambio
        ? [...pares, ...(parBorrador ? [parBorrador] : [])].map((p) => ({ ...p, ids: [p.a, p.b], desde: p.fecha, hasta: p.fecha }))
        : elegidos.map((e) => {
            const id = e.users_company_id;
            const p = propios[id];
            const desde = p?.desde ?? form.desde;
            const hasta = p?.hasta ?? (form.hasta || form.desde);
            return { id, ids: [id], empleado: e, propio: Boolean(p), desde, hasta, turno: p?.turno ?? turnoGeneral, motivo: p?.motivo ?? '' };
        });

    // Turno actual de todos los días que cambian, para el antes y el después.
    const idsActuales = [...new Set(casos.flatMap((c) => c.ids))];
    const fechasTodas = casos.flatMap((c) => [c.desde, c.hasta || c.desde]).filter(Boolean).sort();
    const desdeAct = fechasTodas[0];
    const hastaAct = fechasTodas[fechasTodas.length - 1];
    const claveActuales = `${idsActuales.join(',')}|${desdeAct}|${hastaAct}`;
    useEffect(() => {
        setActuales([]);
        if (idsActuales.length === 0 || !desdeAct || !hastaAct || hastaAct < desdeAct) return;
        cambioTurnoService.getHorarios(idsActuales, desdeAct, hastaAct).then(({ data }) => setActuales(data)).catch(() => setActuales([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [claveActuales]);
    const turnoDe = (uc, fecha) => actuales.find((h) => h.users_company_id === uc && h.fecha === fecha);

    const textoNuevo = (t) => {
        if (form.tipo === 'libre') return 'Libre';
        if (t.modo === 'descanso') return 'Descanso';
        if (t.modo === 'plantilla') {
            const p = plantillas.find((x) => String(x.idhorario_plantilla) === String(t.plantillaId));
            return p ? textoTurno(p) : '—';
        }
        return t.entrada && t.salida ? `${t.entrada}–${t.salida}` : '—';
    };

    const personalizar = (c) => setPropios((p) => ({ ...p, [c.id]: { desde: c.desde, hasta: c.hasta, turno: { ...c.turno }, motivo: '' } }));
    const usarGeneral = (id) => setPropios((p) => { const n = { ...p }; delete n[id]; return n; });
    const cambiarPropio = (id, cambios) => setPropios((p) => ({ ...p, [id]: { ...p[id], ...cambios } }));

    const agregarPareja = () => {
        if (!parBorrador) return;
        setPares((l) => [...l, parBorrador]);
        setForm((f) => ({ ...f, empleado: null, empleado2: null }));
    };

    const enviar = async (e) => {
        e.preventDefault();
        setError(null);
        const items = casos.map((c) => {
            const propio = (c.motivo || '').trim();
            if (intercambio) return { empleado_id: c.a, empleado2_id: c.b, fecha: c.fecha, ...(propio ? { motivo: propio } : {}) };
            const item = { empleado_id: c.id, desde: c.desde, hasta: c.hasta || c.desde, ...(propio ? { motivo: propio } : {}) };
            if (form.tipo === 'cambio_horario') {
                if (c.turno.modo === 'descanso') item.es_descanso = true;
                else if (c.turno.modo === 'plantilla') item.plantilla_id = Number(c.turno.plantillaId);
                else Object.assign(item, { hora_entrada: c.turno.entrada, hora_salida: c.turno.salida, minutos_almuerzo: Number(c.turno.almuerzo) || 0 });
            }
            return item;
        });
        setEnviando(true);
        try {
            const { data } = await cambioTurnoService.solicitar({ tipo: form.tipo, motivo: form.motivo.trim(), items });
            const personas = intercambio ? casos.flatMap((c) => c.ids).map((id) => porId.get(id)) : elegidos;
            const gestores = [...new Set(personas.filter((p) => p && !p.autoaprobada && p.gestor).map((p) => nombrePropio(p.gestor)))];
            onEnviada(gestores.join(', '), Boolean(data?.autoaprobada), data?.creadas ?? 1);
        } catch (err) {
            const msg = err.response?.data?.message || 'No se pudo enviar la solicitud';
            const detalles = err.response?.data?.detalles;
            setError(Array.isArray(detalles) ? `${msg}: ${detalles.join(', ')}` : msg);
        } finally {
            setEnviando(false);
        }
    };

    const personas = intercambio ? casos.flatMap((c) => c.ids).map((id) => porId.get(id)).filter(Boolean) : elegidos;
    const conAprobador = personas.length > 0 && personas.every((p) => p.gestor_id || p.autoaprobada);
    const casosValidos = casos.length > 0 && casos.every((c) => (intercambio
        ? Boolean(c.fecha && c.fecha >= hoy)
        : rangoValido(c.desde, c.hasta) && (form.tipo === 'libre' || turnoValido(c.turno))));
    // Cada caso con su motivo o, si no lo tiene, el general (§145.1).
    const sinMotivo = casos.filter((c) => !(c.motivo || '').trim()).length;
    const valido = (sinMotivo === 0 || Boolean(form.motivo.trim())) && conAprobador && casosValidos;
    const todasPropias = personas.length > 0 && personas.every((p) => p.autoaprobada);
    const n = casos.length;

    return (
        <div className="ai-overlay" onClick={onCerrar}>
            <div className="ai-modal" style={{ maxWidth: 860, width: '96vw' }} onClick={(e) => e.stopPropagation()}>
                <div className="ai-modal-head">
                    <span className="ai-modal-icon"><CalendarClock size={20} strokeWidth={1.75} /></span>
                    <div><h3 className="ai-modal-title">Nueva novedad de asistencia</h3><p className="ai-modal-sub">Una o varias personas de tu equipo o tu centro de costo, con lo mismo para todas o con lo suyo cada una · le llega a su jefe de operaciones; si la persona la gestionas tú, queda aprobada</p></div>
                    <button type="button" className="ai-icon-btn" onClick={onCerrar} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                </div>
                <form onSubmit={enviar}>
                    <div className="ai-modal-body ai-stack" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
                        <div className="ai-seg" style={{ alignSelf: 'flex-start' }}>
                            {[['cambio_horario', 'Cambio de turno'], ['libre', 'Libre'], ['intercambio', 'Intercambio entre dos']].map(([valor, texto]) => (
                                <span key={valor} className={form.tipo === valor ? 'is-active' : ''} style={{ cursor: 'pointer' }}
                                    onClick={() => { setForm((f) => ({ ...f, tipo: valor, empleado: null, empleado2: null })); setPropios({}); setPares([]); }}>{texto}</span>
                            ))}
                        </div>

                        {!empleados ? <p className="ai-help">Cargando empleados…</p> : intercambio ? (
                            <>
                                <SelectorEmpleado
                                    empleados={empleados} valor={form.empleado} etiqueta={pares.length ? 'Otra pareja · primer empleado' : 'Primer empleado'}
                                    onCambiar={(id) => setForm((f) => ({ ...f, empleado: id, empleado2: null }))}
                                />
                                {emp1 && (
                                    <SelectorEmpleado empleados={candidatos2} valor={form.empleado2} etiqueta="Segundo empleado" onCambiar={(id) => set('empleado2', id)} />
                                )}
                                <div className="ai-row" style={{ gap: 8, alignItems: 'flex-end' }}>
                                    <div className="ai-field" style={{ flex: 1 }}>
                                        <label className="ai-label">Fecha <em>*</em></label>
                                        <input type="date" min={hoy} className="ai-input" value={form.fecha} onChange={(e) => set('fecha', e.target.value)} />
                                    </div>
                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={agregarPareja} disabled={!parBorrador}
                                        title="Guarda esta pareja en la lista y deja elegir otra">
                                        <Plus size={14} strokeWidth={1.75} /> Agregar otra pareja
                                    </button>
                                </div>
                            </>
                        ) : (
                            <SelectorVarios empleados={empleados} valor={form.varios}
                                onCambiar={(lista) => setForm((f) => ({ ...f, varios: lista, plantillaId: f.varios[0] === lista[0] ? f.plantillaId : '' }))} />
                        )}

                        {!intercambio && (
                            <>
                                <div className="ai-form-grid">
                                    <div className="ai-field">
                                        <label className="ai-label">Desde <em>*</em>{form.varios.length > 1 ? ' · para todos' : ''}</label>
                                        <input type="date" required min={hoy} className="ai-input" value={form.desde}
                                            onChange={(e) => setForm((f) => ({ ...f, desde: e.target.value, hasta: f.hasta && f.hasta < e.target.value ? e.target.value : f.hasta }))} />
                                    </div>
                                    <div className="ai-field">
                                        <label className="ai-label">Hasta</label>
                                        <input type="date" min={form.desde || hoy} className="ai-input" value={form.hasta} onChange={(e) => set('hasta', e.target.value)} />
                                    </div>
                                </div>
                                {form.tipo === 'libre' && (
                                    <p className="ai-help">Día(s) libre(s) completo(s). Al aprobarse no cuentan como ausencia ni llegada tarde. Los días que ya son de descanso no se piden. Para darle otro día a alguien, usa "Personalizar" en su fila.</p>
                                )}
                                {form.tipo === 'cambio_horario' && (
                                    <div className="ai-field">
                                        <label className="ai-label">Turno nuevo <em>*</em>{form.varios.length > 1 ? ' · para todos' : ''}</label>
                                        <EditorTurno turno={turnoGeneral} plantillas={plantillas} habilitado={Boolean(emp1)}
                                            onCambiar={(t) => setForm((f) => ({ ...f, ...t }))} />
                                    </div>
                                )}
                            </>
                        )}

                        {/* Así quedaría: una fila por persona; "Personalizar" le da sus propias fechas y su turno. */}
                        {!intercambio && casos.length > 0 && (
                            <div className="ai-field">
                                <label className="ai-label">Así quedaría · {n} {n === 1 ? 'persona' : 'personas'}{n > 1 ? ' · "Personalizar" para cambiarle las fechas, el turno o el motivo a una sola' : ''}</label>
                                <div style={{ maxHeight: 320, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                                    {casos.map((c) => {
                                        const dias = fechasEntre(c.desde, c.hasta);
                                        return (
                                            <div key={c.id} style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', background: c.propio ? 'var(--surface-100)' : 'transparent' }}>
                                                <div className="ai-row" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                                                    <div style={{ minWidth: 0 }}>
                                                        <div style={{ fontWeight: 600, fontSize: 13 }}>
                                                            {nombrePropio(c.empleado.nombre)}{c.propio && <span className="ai-muted" style={{ fontWeight: 500 }}> · personalizado</span>}
                                                        </div>
                                                        <div style={{ fontSize: 12.5 }}>
                                                            <span className="ai-muted">{dias.length ? textoRango(c.desde, c.hasta) : 'Fechas no válidas'}</span>
                                                            {' · '}<strong>{textoNuevo(c.turno)}</strong>
                                                        </div>
                                                        {c.motivo.trim() && <div style={{ fontSize: 12 }}>Motivo: {c.motivo.trim()}</div>}
                                                        <div className="ai-muted" style={{ fontSize: 12 }}>
                                                            Actual: {dias.map((f) => {
                                                                const actual = turnoDe(c.id, f);
                                                                return `${fmtDia(f)} ${actual ? textoTurno(actual) : 'Sin horario'}`;
                                                            }).join(' · ')}
                                                        </div>
                                                    </div>
                                                    {n > 1 && (c.propio
                                                        ? <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => usarGeneral(c.id)}>Usar el general</button>
                                                        : <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => personalizar(c)}>Personalizar</button>)}
                                                </div>
                                                {c.propio && (
                                                    <div className="ai-stack" style={{ gap: 6, marginTop: 8 }}>
                                                        <div className="ai-form-grid">
                                                            <input type="date" min={hoy} className="ai-input" aria-label="Desde" value={c.desde}
                                                                onChange={(e) => cambiarPropio(c.id, { desde: e.target.value, hasta: c.hasta && c.hasta < e.target.value ? e.target.value : c.hasta })} />
                                                            <input type="date" min={c.desde || hoy} className="ai-input" aria-label="Hasta" value={c.hasta}
                                                                onChange={(e) => cambiarPropio(c.id, { hasta: e.target.value })} />
                                                        </div>
                                                        {form.tipo === 'cambio_horario' && (
                                                            <EditorTurno turno={c.turno} plantillas={plantillas} habilitado compacto
                                                                onCambiar={(t) => cambiarPropio(c.id, { turno: t })} />
                                                        )}
                                                        <input className="ai-input" maxLength={500} aria-label="Motivo de esta persona" value={c.motivo}
                                                            placeholder="Motivo de esta persona (si lo dejas vacío, usa el general)"
                                                            onChange={(e) => cambiarPropio(c.id, { motivo: e.target.value })} />
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                                {n > 1 && <p className="ai-help">Se crea una solicitud por persona, cada una con su motivo o con el general.</p>}
                            </div>
                        )}

                        {/* Intercambios: las parejas de la lista, cada una con su fecha. */}
                        {intercambio && casos.length > 0 && (
                            <div className="ai-field">
                                <label className="ai-label">Así quedaría · {n} {n === 1 ? 'intercambio' : 'intercambios'}</label>
                                <table className="ai-table" style={{ fontSize: 12.5 }}>
                                    <tbody>
                                        {casos.map((c, i) => {
                                            const a = porId.get(c.a);
                                            const b = porId.get(c.b);
                                            const t1 = turnoDe(c.a, c.fecha);
                                            const t2 = turnoDe(c.b, c.fecha);
                                            const enLista = i < pares.length;
                                            return (
                                                <tr key={`${c.a}-${c.b}-${i}`}>
                                                    <td>
                                                        <div style={{ fontWeight: 600 }}>{nombrePropio(a?.nombre)} <ArrowLeftRight size={12} /> {nombrePropio(b?.nombre)}</div>
                                                        <div className="ai-muted">{t1 ? textoTurno(t1) : 'Sin horario'} ⇄ {t2 ? textoTurno(t2) : 'Sin horario'}</div>
                                                        {(!t1 || !t2) && <div className="ai-help is-error" style={{ margin: 0 }}>Los dos deben tener turno ese día.</div>}
                                                        {enLista && (
                                                            <input className="ai-input" maxLength={500} aria-label="Motivo de esta pareja" style={{ marginTop: 6 }} value={c.motivo || ''}
                                                                placeholder="Motivo de esta pareja (si lo dejas vacío, usa el general)"
                                                                onChange={(e) => setPares((l) => l.map((p, j) => (j === i ? { ...p, motivo: e.target.value } : p)))} />
                                                        )}
                                                    </td>
                                                    <td style={{ width: 170 }}>
                                                        {enLista
                                                            ? <input type="date" min={hoy} className="ai-input" aria-label="Fecha" value={c.fecha}
                                                                onChange={(e) => setPares((l) => l.map((p, j) => (j === i ? { ...p, fecha: e.target.value } : p)))} />
                                                            : <span className="ai-muted">{fmtDia(c.fecha)}</span>}
                                                    </td>
                                                    <td style={{ width: 40 }}>
                                                        {enLista && (
                                                            <button type="button" className="ai-icon-btn" aria-label="Quitar pareja" onClick={() => setPares((l) => l.filter((_, j) => j !== i))}>
                                                                <X size={14} strokeWidth={1.75} />
                                                            </button>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                                <p className="ai-help">Cada pareja intercambia su turno en su fecha y puede llevar su propio motivo. Para otra pareja, elígela arriba y pulsa "Agregar otra pareja".</p>
                            </div>
                        )}

                        <div className="ai-field">
                            <label className="ai-label">Motivo {sinMotivo > 0 && <em>*</em>}{n > 1 ? ` · para todos${sinMotivo < n ? ` los que no tienen el suyo (${sinMotivo})` : ''}` : ''}</label>
                            <textarea className="ai-input" rows={3} style={{ height: 'auto', padding: '10px 12px' }}
                                value={form.motivo} onChange={(e) => set('motivo', e.target.value)} placeholder={form.tipo === 'libre' ? 'Por qué se necesita el libre' : 'Por qué se necesita el cambio'} />
                        </div>
                        {error && <p className="ai-help is-error">{error}</p>}
                    </div>
                    <div className="ai-modal-foot">
                        <button type="button" className="ai-btn ai-btn--secondary" onClick={onCerrar}>Cancelar</button>
                        <button type="submit" className="ai-btn ai-btn--primary" disabled={enviando || !valido}>
                            {enviando ? 'Enviando…' : `${todasPropias ? 'Registrar y aprobar' : 'Enviar solicitud'}${n > 1 ? ` (${n})` : ''}`}
                        </button>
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
    // Coordinador (§147): las novedades de su centro de costo, solo consulta, y el filtro por quien las pidió.
    const [centro, setCentro] = useState([]);
    const [verCentro, setVerCentro] = useState(false);
    const [coordinador, setCoordinador] = useState('');
    // Director (§176): todas las novedades de su árbol, las pidiera y aprobara quien fuera. Las pendientes de sus jefes
    // también las aprueba o rechaza él (`puede_resolver`, §177).
    const [arbol, setArbol] = useState([]);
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

    const tabElegida = useRef(false);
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
            // ver_campania = coordinador con centro de costo (§101): ve las de su centro.
            const pe = await asistenciaService.getPermisosEquipo().then((r) => r.data).catch(() => ({}));
            const conCentro = Boolean(pe.ver_campania);
            const [b, m, c, a] = await Promise.all([
                aprueba ? cambioTurnoService.getBandeja() : Promise.resolve({ data: [] }),
                p.puede_solicitar ? cambioTurnoService.getMias() : Promise.resolve({ data: [] }),
                conCentro ? cambioTurnoService.getDelCentro() : Promise.resolve({ data: [] }),
                p.ver_arbol ? cambioTurnoService.getDelArbol() : Promise.resolve({ data: [] })
            ]);
            setBandeja(b.data);
            setMias(m.data);
            setCentro(c.data);
            setVerCentro(conCentro);
            setArbol(a.data);
            // El director sin nada por aprobar entra directo a la traza de su equipo, en todos los estados.
            const directoAlArbol = p.ver_arbol && !b.data.some((s) => s.estado === 'pendiente');
            if (!tabElegida.current) {
                tabElegida.current = true;
                setTab(directoAlArbol ? 'arbol' : aprueba ? 'bandeja' : 'mias');
                if (directoAlArbol) setFiltro('');
            }
        } catch (err) {
            setMensaje(err.response?.data?.message || 'No se pudieron cargar las solicitudes');
        } finally {
            setLoading(false);
        }
    }, [financiera]);

    useEffect(() => { cargar(); }, [cargar]);
    useEffect(() => escucharAsistencia('asistencia:notificacion', cargar), [cargar]);

    // En "Mi centro de costo" y "Todo mi equipo", el filtro por coordinador va antes de los mosaicos para que cuenten lo de ese coordinador.
    const fuente = useMemo(() => {
        if (tab === 'centro' || tab === 'arbol') return (tab === 'centro' ? centro : arbol).filter((s) => !coordinador || s.solicitante === coordinador);
        return tab === 'bandeja' ? bandeja : tab === 'mias' ? mias : todas;
    }, [tab, centro, arbol, coordinador, bandeja, mias, todas]);
    const coordinadores = useMemo(() => [...new Set((tab === 'arbol' ? arbol : centro).map((s) => s.solicitante).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, 'es')), [tab, arbol, centro]);
    const elegirTab = (id) => {
        setTab(id);
        setCoordinador('');
        if (id === 'arbol') setFiltro('');
    };
    const visibles = useMemo(() => {
        const q = normalizarNombre(busqueda);
        return fuente.filter((s) => (!filtro || s.estado === filtro) && (!tipo || s.tipo === tipo) && (!q || [s.solicitante, s.aprobador, ...s.dias.map((d) => d.empleado)]
            .some((n) => normalizarNombre(n).includes(q))));
    }, [fuente, filtro, tipo, busqueda]);

    // Aprobar todas las pendientes que el jefe tiene en pantalla (§144), con confirmación.
    const pendientesVisibles = tab === 'bandeja' ? visibles.filter((s) => s.estado === 'pendiente')
        : tab === 'arbol' ? visibles.filter((s) => s.puede_resolver) : [];
    const [confirmarTodas, setConfirmarTodas] = useState(false);
    const [aprobandoTodas, setAprobandoTodas] = useState(false);
    useEffect(() => { setConfirmarTodas(false); }, [tab, filtro, tipo, busqueda]);
    const aprobarTodas = async () => {
        setAprobandoTodas(true);
        setMensaje(null);
        try {
            const { data } = await cambioTurnoService.aprobarVarias(pendientesVisibles.map((s) => s.idsolicitud_cambio_turno));
            const omitidas = data?.omitidas?.length || 0;
            setConfirmarTodas(false);
            await resuelta(`${data?.aprobadas ?? 0} ${data?.aprobadas === 1 ? 'solicitud aprobada' : 'solicitudes aprobadas'}: los horarios ya quedaron cambiados.${omitidas ? ` ${omitidas} no se pudieron aprobar (ya resueltas o la persona cambió de equipo).` : ''}`);
        } catch (err) {
            setMensaje(err.response?.data?.message || 'No se pudieron aprobar las solicitudes');
        } finally {
            setAprobandoTodas(false);
        }
    };

    const resuelta = async (texto) => {
        setMensaje(null);
        setAviso(texto);
        await cargar();
        avisarCambioContadores();
    };

    if (loading) return <div className="ai-content"><CargandoVista /></div>;

    const tabs = [
        ...(permisos?.puede_aprobar || permisos?.puede_aprobar_novedades ? [{ id: 'bandeja', label: 'Por aprobar', icono: Inbox, count: bandeja.filter((s) => s.estado === 'pendiente').length }] : []),
        ...(permisos?.puede_solicitar ? [{ id: 'mias', label: 'Mis solicitudes', icono: Send, count: mias.filter((s) => s.estado === 'pendiente').length }] : []),
        ...(verCentro ? [{ id: 'centro', label: 'Mi centro de costo', icono: Building2, count: centro.filter((s) => s.estado === 'pendiente').length }] : []),
        ...(permisos?.ver_arbol ? [{ id: 'arbol', label: 'Todo mi equipo', icono: Users, count: arbol.length }] : [])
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
                    : 'Cambio de turno y libre · los pide el coordinador y los aprueba el jefe de operaciones; los que sube el jefe o el director quedan aprobados'}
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
                        {(tab === 'centro' || tab === 'arbol') && (
                            <select className="ai-input ai-monitor-select" value={coordinador} onChange={(e) => setCoordinador(e.target.value)} aria-label="Quién la pidió">
                                <option value="">{tab === 'arbol' ? 'Pedidas por todos' : 'Todos los coordinadores'} ({coordinadores.length})</option>
                                {coordinadores.map((c) => <option key={c} value={c}>Pedidas por {nombrePropio(c)}</option>)}
                            </select>
                        )}
                        {tabs.length > 1 && (
                            <div className="ai-seg" role="tablist" aria-label="Bandeja">
                                {tabs.map((t) => (
                                    <span key={t.id} role="tab" tabIndex={0} aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : ''}
                                        style={{ cursor: 'pointer' }} onClick={() => elegirTab(t.id)}
                                        onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') elegirTab(t.id); }}>
                                        <t.icono size={14} strokeWidth={1.9} /> {t.label} <span className="ai-count">{t.count}</span>
                                    </span>
                                ))}
                            </div>
                        )}
                    </BarraFiltros>

                    {pendientesVisibles.length > 1 && (
                        <div className="ai-row" style={{ gap: 8, justifyContent: 'flex-end', marginBottom: 10 }}>
                            {confirmarTodas ? (
                                <>
                                    <span style={{ fontSize: 13 }}>¿Aprobar las {pendientesVisibles.length} solicitudes pendientes que ves{tab === 'arbol' ? ', aunque le lleguen a otro jefe' : ''}? Sus horarios cambian de una vez.</span>
                                    <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => setConfirmarTodas(false)} disabled={aprobandoTodas}>Cancelar</button>
                                    <button type="button" className="ai-btn ai-btn--sm ai-btn--primary" onClick={aprobarTodas} disabled={aprobandoTodas}>
                                        {aprobandoTodas ? 'Aprobando…' : 'Sí, aprobar todas'}
                                    </button>
                                </>
                            ) : (
                                <button type="button" className="ai-btn ai-btn--sm ai-btn--primary" onClick={() => setConfirmarTodas(true)}>
                                    <CheckCircle2 size={14} strokeWidth={1.75} /> Aprobar todas ({pendientesVisibles.length})
                                </button>
                            )}
                        </div>
                    )}
                    {visibles.length === 0 ? (
                        <VistaVacia icono={CalendarClock}>No hay solicitudes con este filtro.</VistaVacia>
                    ) : (
                        <div>
                            {visibles.map((s) => (
                                <TarjetaSolicitud key={s.idsolicitud_cambio_turno} s={s} conAcciones={tab === 'bandeja' || (tab === 'arbol' && Boolean(s.puede_resolver))} onResuelta={resuelta} onError={(m) => { setAviso(null); setMensaje(m); }} />
                            ))}
                        </div>
                    )}
                </>
            )}

            {modal && (
                <ModalSolicitud
                    onCerrar={() => setModal(false)}
                    onEnviada={async (aprobador, autoaprobada, creadas) => {
                        setModal(false);
                        setTab('mias');
                        setFiltro('');
                        const varias = creadas > 1 ? `${creadas} solicitudes` : 'Solicitud';
                        setAviso(autoaprobada
                            ? (creadas > 1 ? `${creadas} novedades registradas y aprobadas: los horarios ya quedaron cambiados.` : 'Novedad registrada y aprobada: el horario ya quedó cambiado.')
                            : `${varias} ${creadas > 1 ? 'enviadas' : 'enviada'}${aprobador ? ` a ${aprobador}` : ''}. Te avisaremos cuando ${creadas > 1 ? 'las' : 'la'} responda.`);
                        await cargar();
                    }}
                />
            )}
        </div>
    );
};

export default CambiosTurno;
