import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Clock3, Check, CheckCheck, X, Plus, Search, CheckCircle2, XCircle, Inbox, Send, FileSpreadsheet, CalendarClock, UserX } from 'lucide-react';
import HorasExtraExcelModal from './HorasExtraExcelModal';
import SelectorVistaEquipo from './SelectorVistaEquipo';
import { useAuth } from '../../context/AuthContext';
import { asistenciaService, cambioTurnoService } from '../../services/api';
import { formatearFecha } from '../../utils/fecha';
import { formatearDuracion } from '../../utils/tiempoAsistencia';
import { nombrePropio, iniciales } from '../../utils/formatoRRHH';
import { normalizarNombre } from '../../utils/catalogosRRHH';
import { avisarCambioContadores } from '../../utils/eventosAsistencia';
import { escucharAsistencia } from '../../utils/socketAsistencia';
import { OPCIONES_CLASE, etiquetaClase, textoCumplimiento, formatearMinutos } from '../../utils/reporteHorasExtra';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, PanelVista, Pastilla, CargandoVista, VistaVacia, COLOR_SOLICITUD, TONO } from '../ui';

// Filtros de "Horas extra" (§113.1): lo que falta por decidir o vigilar y cómo terminó cada una. El reporte de
// horas extra solo trae las cumplidas (lo que se paga). La categoría la calcula el servidor.
const CATEGORIAS = {
    pendiente: { label: 'Pendientes', singular: 'Pendiente', color: COLOR_SOLICITUD.pendiente },
    por_cumplir: { label: 'Por cumplir', singular: 'Por cumplir', color: TONO.info },
    cumplida: { label: 'Cumplidas', singular: 'Cumplida', color: TONO.exito },
    no_cumplida: { label: 'No cumplidas', singular: 'No cumplida', color: TONO.novedad },
    rechazada: { label: 'Rechazadas', singular: 'Rechazada', color: COLOR_SOLICITUD.rechazada },
    cancelada: { label: 'Canceladas', singular: 'Cancelada', color: TONO.neutro }
};
const ICONO_CATEGORIA = { pendiente: Clock3, por_cumplir: CalendarClock, cumplida: CheckCircle2, no_cumplida: UserX, rechazada: XCircle };
const categoriaDe = (h) => h.categoria || h.estado;

// Vista previa de la clasificación: como mucho para estas personas (cada una se calcula con su turno).
const MAX_PREVIA = 10;

const hhmm = (h) => (h ? String(h).slice(0, 5) : '');
const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const fmtDia = (f) => formatearFecha(f, { weekday: 'short', day: 'numeric', month: 'short' });
const franja = (h) => (h.hora_inicio && h.hora_fin ? `${hhmm(h.hora_inicio)}–${hhmm(h.hora_fin)}` : null);

const Tramos = ({ tramos }) => (tramos?.length > 0 ? (
    <div className="ai-req-meta" style={{ marginTop: 4, flexWrap: 'wrap' }}>
        {tramos.map((t) => <Pastilla key={t.clase} color={TONO.suave}>{etiquetaClase(t.clase)}: {formatearDuracion(t.minutos)}</Pastilla>)}
    </div>
) : null);

// ---------------------------------------------------------------------------------------------
// Modal del jefe: pide horas extra para una o varias personas de su equipo, en la misma franja.
export const ModalSolicitud = ({ onCerrar, onEnviada, autoaprobada = false }) => {
    const [equipo, setEquipo] = useState(null);
    const [seleccion, setSeleccion] = useState([]);
    const [busqueda, setBusqueda] = useState('');
    const [form, setForm] = useState({ fecha: hoyBogota(), inicio: '', fin: '', motivo: '' });
    const [previa, setPrevia] = useState(null);
    const [error, setError] = useState(null);
    const [enviando, setEnviando] = useState(false);

    // Su equipo directo, con quién aprueba (su director, o él mismo si es director: §94). El director trae todo su árbol (§148).
    useEffect(() => {
        asistenciaService.getEquipoHorasExtra()
            .then(({ data }) => setEquipo(data))
            .catch((err) => { setEquipo([]); setError(err.response?.data?.message || 'No se pudo cargar tu equipo'); });
    }, []);

    const director = equipo?.[0]?.gestor || null;
    // Un director no necesita quién le apruebe: sus solicitudes nacen aprobadas (§94).
    const sinDirector = !autoaprobada && equipo && equipo.length > 0 && !equipo[0].gestor_id;
    const filtrados = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return (equipo || []).filter((e) => !q || e.nombre.toLowerCase().includes(q) || String(e.cedula).includes(q)
            || String(e.centro_costo || '').toLowerCase().includes(q));
    }, [equipo, busqueda]);
    const nombreDe = (id) => nombrePropio(equipo?.find((e) => e.users_company_id === id)?.nombre || '');

    const alternar = (id) => setSeleccion((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    const todosFiltrados = filtrados.length > 0 && filtrados.every((e) => seleccion.includes(e.users_company_id));
    const alternarFiltrados = () => {
        const ids = filtrados.map((e) => e.users_company_id);
        setSeleccion((s) => (todosFiltrados ? s.filter((x) => !ids.includes(x)) : [...new Set([...s, ...ids])]));
    };

    const franjaValida = Boolean(form.inicio && form.fin && form.inicio !== form.fin);
    const paraPrevia = seleccion.slice(0, MAX_PREVIA);
    const clavePrevia = `${paraPrevia.join(',')}|${form.fecha}|${form.inicio}|${form.fin}`;
    useEffect(() => {
        setPrevia(null);
        if (paraPrevia.length === 0 || !franjaValida) return undefined;
        let vigente = true;
        asistenciaService.previsualizarHoraExtra({ empleados: paraPrevia, fecha: form.fecha, hora_inicio: form.inicio, hora_fin: form.fin })
            .then(({ data }) => { if (vigente) setPrevia(data); })
            .catch(() => { if (vigente) setPrevia([]); });
        return () => { vigente = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [clavePrevia]);

    const enviar = async (e) => {
        e.preventDefault();
        setError(null);
        setEnviando(true);
        try {
            const { data } = await asistenciaService.solicitarHoraExtra({
                empleados: seleccion, fecha: form.fecha, hora_inicio: form.inicio, hora_fin: form.fin, motivo: form.motivo.trim()
            });
            onEnviada(data);
        } catch (err) {
            setError(err.response?.data?.message || 'No se pudo enviar la solicitud');
        } finally {
            setEnviando(false);
        }
    };

    const valido = seleccion.length > 0 && franjaValida && form.motivo.trim() && !sinDirector;

    return (
        <div className="ai-overlay" onClick={onCerrar}>
            <div className="ai-modal" onClick={(e) => e.stopPropagation()}>
                <div className="ai-modal-head">
                    <span className="ai-modal-icon"><Clock3 size={20} strokeWidth={1.75} /></span>
                    <div>
                        <h3 className="ai-modal-title">Solicitar horas extra</h3>
                        <p className="ai-modal-sub">{autoaprobada ? 'Quedan aprobadas al crearlas, sin pasar por aprobación' : director ? <>La aprueba <strong>{nombrePropio(director)}</strong></> : 'Queda pendiente de aprobación de tu director'}</p>
                    </div>
                    <button type="button" className="ai-icon-btn" onClick={onCerrar} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                </div>
                <form onSubmit={enviar}>
                    <div className="ai-modal-body ai-stack" style={{ maxHeight: '68vh', overflowY: 'auto' }}>
                        {sinDirector && <p className="ai-help is-error">No tienes en RRHH un jefe que apruebe tus solicitudes: pide que lo asignen en tu ficha.</p>}

                        <div className="ai-field">
                            <label className="ai-label">Personas <em>*</em> {seleccion.length > 0 && <span className="ai-muted">· {seleccion.length} elegidas</span>}</label>
                            <div style={{ position: 'relative' }}>
                                <Search size={14} strokeWidth={1.75} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-subtle)' }} />
                                <input className="ai-input" style={{ paddingLeft: 30 }} placeholder="Buscar por nombre, cédula o centro de costo" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
                            </div>
                            {!equipo ? <p className="ai-help">Cargando tu equipo…</p> : (
                                <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', marginTop: 4, maxHeight: 220, overflowY: 'auto' }}>
                                    {filtrados.length > 0 && (
                                        <label className="ai-row" style={{ padding: '6px 12px', gap: 8, borderBottom: '1px solid var(--border)', cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
                                            <input type="checkbox" checked={todosFiltrados} onChange={alternarFiltrados} /> {busqueda ? 'Todos los que coinciden' : 'Todo el equipo'} ({filtrados.length})
                                        </label>
                                    )}
                                    {filtrados.map((e) => (
                                        <label key={e.users_company_id} className="ai-row" style={{ padding: '6px 12px', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                                            <input type="checkbox" checked={seleccion.includes(e.users_company_id)} onChange={() => alternar(e.users_company_id)} />
                                            <span>{nombrePropio(e.nombre)} <span className="ai-muted" style={{ fontSize: 12 }}>· {[e.centro_costo, e.cargo].filter(Boolean).join(' · ')}</span></span>
                                        </label>
                                    ))}
                                    {filtrados.length === 0 && <p className="ai-help" style={{ padding: '8px 12px' }}>Sin resultados.</p>}
                                </div>
                            )}
                        </div>

                        <div className="ai-field">
                            <label className="ai-label">Fecha <em>*</em></label>
                            <input type="date" required className="ai-input" value={form.fecha} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
                        </div>
                        <div className="ai-form-grid">
                            <div className="ai-field">
                                <label className="ai-label">Hora inicio <em>*</em></label>
                                <input type="time" required className="ai-input" value={form.inicio} onChange={(e) => setForm({ ...form, inicio: e.target.value })} />
                            </div>
                            <div className="ai-field">
                                <label className="ai-label">Hora fin <em>*</em></label>
                                <input type="time" required className="ai-input" value={form.fin} onChange={(e) => setForm({ ...form, fin: e.target.value })} />
                            </div>
                        </div>

                        {franjaValida && seleccion.length > 0 && (
                            <div className="ai-field">
                                <label className="ai-label">Clasificación</label>
                                {!previa ? <p className="ai-help">Calculando…</p> : (
                                    <>
                                        {previa.map((p) => (
                                            <div key={p.users_company_id} style={{ fontSize: 13, marginBottom: 4 }}>
                                                <strong>{nombreDe(p.users_company_id)}</strong>
                                                {p.tramos.length > 0 ? <Tramos tramos={p.tramos} /> : <span className="ai-muted"> · esa franja no suma tiempo extra</span>}
                                            </div>
                                        ))}
                                        {seleccion.length > MAX_PREVIA && <p className="ai-help">… y {seleccion.length - MAX_PREVIA} personas más.</p>}
                                        <p className="ai-help">La determina el sistema según el turno de cada persona, la fecha y el umbral nocturno. {autoaprobada ? 'Queda aprobada con esta clasificación.' : 'El director puede ajustarla al aprobar.'}</p>
                                    </>
                                )}
                            </div>
                        )}

                        <div className="ai-field">
                            <label className="ai-label">Motivo <em>*</em></label>
                            <textarea required className="ai-input" style={{ height: 'auto', padding: '10px 12px' }} rows={3} value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} />
                        </div>
                        {error && <p className="ai-help is-error">{error}</p>}
                    </div>
                    <div className="ai-modal-foot">
                        <button type="button" className="ai-btn ai-btn--secondary" onClick={onCerrar}>Cancelar</button>
                        <button type="submit" className="ai-btn ai-btn--primary" disabled={enviando || !valido}>
                            {enviando ? 'Enviando…' : seleccion.length > 1 ? `Solicitar para ${seleccion.length}` : 'Enviar solicitud'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

// ---------------------------------------------------------------------------------------------
// Horas extra (asistencia.md §32, flujo de §51). Tres vistas:
// - empleado: solo consulta las suyas (ya no las pide);
// - jefe de operaciones: las solicita para su equipo y sigue su estado y el de las de su gente en "Mi equipo";
// - director: "Por aprobar", las que le piden sus jefes; aprueba (ajustando la clasificación) o rechaza.
// Las pendientes del flujo anterior (las pidió el empleado) siguen en la bandeja de su jefe.
// `vistaEquipo` (asistencia.md §147): el coordinador, desde Equipo → Horas extra, ve en solo consulta las horas extra de
// su equipo y su centro de costo (las mismas personas de Hoy), con quién las pidió y quién las aprueba.
// `incrustada`: dentro de la vista de horas extra (§170), pestaña "Por aprobar y mi equipo".
const HorasExtra = ({ vistaEquipo = false, incrustada = false }) => {
    const { isDirectorOperaciones, user } = useAuth();
    const miFicha = Number(user?.users_company_id ?? user?.usersCompanyId ?? 0);
    // Con nombre del empleado en cada fila: el jefe y el coordinador en su vista de equipo.
    const deEquipo = isDirectorOperaciones || vistaEquipo;
    const [delCentro, setDelCentro] = useState([]);
    const [busqueda, setBusqueda] = useState('');
    const [pedidaPor, setPedidaPor] = useState('');
    const [propias, setPropias] = useState([]);
    const [solicitadas, setSolicitadas] = useState([]);
    const [bandeja, setBandeja] = useState([]);
    const [puedeAprobar, setPuedeAprobar] = useState(false);
    const [loading, setLoading] = useState(true);
    const [mensaje, setMensaje] = useState(null);
    const [aviso, setAviso] = useState(null);
    const [procesando, setProcesando] = useState(null);
    const [tab, setTab] = useState(null);
    const [estado, setEstado] = useState('pendiente');
    const [modal, setModal] = useState(false);
    const [modalExcel, setModalExcel] = useState(false);

    // Al aprobar, el director confirma la clasificación del servidor o la ajusta (editor de tramos con
    // la propuesta ya cargada). asistencia.md §32.
    const [aprobandoId, setAprobandoId] = useState(null);
    const [tramosAjuste, setTramosAjuste] = useState([]);
    const [rechazandoId, setRechazandoId] = useState(null);
    const [comentarioRechazo, setComentarioRechazo] = useState('');
    // Aprobar todas (§93): confirmación en la misma pantalla y envío en curso.
    const [confirmandoTodas, setConfirmandoTodas] = useState(false);
    const [aprobandoTodas, setAprobandoTodas] = useState(false);
    // Director (§94): lo que pide nace aprobado.
    const [autoaprobada, setAutoaprobada] = useState(false);

    const cargar = useCallback(async () => {
        try {
            if (vistaEquipo) {
                setDelCentro((await asistenciaService.getHorasExtraVistaEquipo()).data);
                return;
            }
            if (!isDirectorOperaciones) {
                setPropias((await asistenciaService.getMisHorasExtra()).data);
                return;
            }
            const [p, s, b] = await Promise.all([
                cambioTurnoService.getPermisos(),
                asistenciaService.getHorasExtraSolicitadas(),
                asistenciaService.getBandejaHorasExtra()
            ]);
            setSolicitadas(s.data);
            setBandeja(b.data);
            // "Por aprobar" es del director; un jefe la ve solo si le quedan pendientes del flujo anterior.
            const aprueba = p.data.puede_aprobar || b.data.length > 0;
            setPuedeAprobar(aprueba);
            setAutoaprobada(Boolean(p.data.horas_extra_autoaprobadas));
            // Abre en "Por aprobar" solo si hay algo que aprobar; si no, en "Mi equipo", donde el jefe ve las que
            // pidió y las de su gente (un jefe con horas extra viejas de su gente en la bandeja abría en una lista casi vacía).
            setTab((t) => t || (b.data.some((h) => h.estado === 'pendiente') ? 'bandeja' : 'mias'));
        } catch (err) {
            setMensaje(err.response?.data?.message || 'No se pudo cargar la información');
        } finally {
            setLoading(false);
        }
    }, [isDirectorOperaciones, vistaEquipo]);

    useEffect(() => { cargar(); }, [cargar]);
    // La confirmación de "Aprobar todas" no sobrevive a un cambio de pestaña o de filtro.
    useEffect(() => { setConfirmandoTodas(false); }, [tab, estado]);
    useEffect(() => escucharAsistencia('asistencia:notificacion', cargar), [cargar]);

    // En la vista del coordinador, la búsqueda (empleado) y "Pedida por" filtran antes de contar los mosaicos.
    const fuente = useMemo(() => {
        if (!vistaEquipo) return !isDirectorOperaciones ? propias : tab === 'bandeja' ? bandeja : solicitadas;
        const q = normalizarNombre(busqueda);
        return delCentro.filter((h) => (!pedidaPor || (h.solicitante || '') === pedidaPor)
            && (!q || normalizarNombre(h.empleado || '').includes(q)));
    }, [vistaEquipo, isDirectorOperaciones, propias, tab, bandeja, solicitadas, delCentro, busqueda, pedidaPor]);
    const solicitantes = useMemo(() => [...new Set(delCentro.map((h) => h.solicitante || ''))]
        .sort((a, b) => a.localeCompare(b, 'es')), [delCentro]);
    const visibles = useMemo(() => fuente.filter((h) => categoriaDe(h) === estado), [fuente, estado]);
    // Por categoría: cuántas hay y sus horas (las cumplidas cuentan lo cumplido; las aprobadas, lo aprobado).
    const kpis = useMemo(() => Object.fromEntries(Object.keys(CATEGORIAS).map((c) => {
        const de = fuente.filter((h) => categoriaDe(h) === c);
        const minutos = de.reduce((acc, h) => acc + (c === 'cumplida' ? (h.cumplimiento?.minutos_cumplidos ?? h.minutos_aprobados ?? 0)
            : (h.minutos_aprobados ?? h.minutos_estimados ?? 0)), 0);
        return [c, { n: de.length, minutos }];
    })), [fuente]);

    const terminar = async (texto) => {
        setAprobandoId(null);
        setRechazandoId(null);
        setTramosAjuste([]);
        setComentarioRechazo('');
        setMensaje(null);
        setAviso(texto);
        await cargar();
        avisarCambioContadores();
    };

    const aprobar = async (id, tramos) => {
        setProcesando(id);
        try {
            await asistenciaService.aprobarHoraExtra(id, tramos ? { tramos } : {});
            await terminar('Horas extra aprobadas.');
        } catch (err) {
            setMensaje(err.response?.data?.message || 'No se pudo aprobar');
        } finally {
            setProcesando(null);
        }
    };

    // Aprueba de una vez las pendientes que se ven en "Por aprobar", cada una con la clasificación que
    // calculó el servidor. Se mandan los ids en pantalla: una que llegue después no se aprueba sin verla.
    const aprobarTodas = async () => {
        const ids = visibles.filter((h) => h.estado === 'pendiente').map((h) => h.idhora_extra);
        if (ids.length === 0) return;
        setAprobandoTodas(true);
        try {
            const { data } = await asistenciaService.aprobarHorasExtraVarias({ ids });
            const omitidas = data?.omitidas?.length || 0;
            setConfirmandoTodas(false);
            await terminar(`Se aprobaron ${data?.aprobadas ?? 0} horas extra.${omitidas ? ` ${omitidas} no se aprobaron (ya estaban resueltas o hay que revisarlas una por una).` : ''}`);
        } catch (err) {
            setMensaje(err.response?.data?.message || 'No se pudieron aprobar');
        } finally {
            setAprobandoTodas(false);
        }
    };

    const confirmarAjuste = (id) => {
        const tramos = tramosAjuste
            .map((t) => ({ clase: t.clase, minutos: Math.round(Number(t.minutos) || 0) }))
            .filter((t) => t.minutos > 0);
        if (tramos.length > 0) aprobar(id, tramos);
    };

    const confirmarRechazo = async (id) => {
        // El motivo es obligatorio (§170): el jefe lo ve en su solicitud.
        if (!comentarioRechazo.trim()) { setMensaje('Escribe el motivo del rechazo'); return; }
        setProcesando(id);
        try {
            await asistenciaService.rechazarHoraExtra(id, { comentario: comentarioRechazo.trim() });
            await terminar('Horas extra rechazadas.');
        } catch (err) {
            setMensaje(err.response?.data?.message || 'No se pudo rechazar');
        } finally {
            setProcesando(null);
        }
    };

    // El jefe cancela una que pidió y sigue pendiente (§170).
    const cancelar = async (id) => {
        setProcesando(id);
        try {
            await asistenciaService.cancelarHoraExtra(id);
            await terminar('Solicitud cancelada.');
        } catch (err) {
            setMensaje(err.response?.data?.message || 'No se pudo cancelar');
        } finally {
            setProcesando(null);
        }
    };

    const abrirAjuste = (h) => {
        setRechazandoId(null);
        setAprobandoId(h.idhora_extra);
        setTramosAjuste(h.tramos?.length
            ? h.tramos.map((t) => ({ clase: t.clase, minutos: String(t.minutos) }))
            : [{ clase: 'extras_diurnas', minutos: '' }]);
    };
    const cambiarTramo = (i, campo, valor) => setTramosAjuste((prev) => prev.map((t, j) => (j === i ? { ...t, [campo]: valor } : t)));

    if (loading) {
        return <div className="ai-content"><CargandoVista /></div>;
    }

    const tabs = isDirectorOperaciones && !vistaEquipo ? [
        ...(puedeAprobar ? [{ id: 'bandeja', label: 'Por aprobar', icono: Inbox, count: bandeja.filter((h) => h.estado === 'pendiente').length }] : []),
        { id: 'mias', label: 'Mi equipo', icono: Send, count: solicitadas.filter((h) => h.estado === 'pendiente').length }
    ] : [];

    const fila = (h) => {
        const enBandeja = tab === 'bandeja';
        const nombre = deEquipo ? nombrePropio(h.empleado || '') : fmtDia(h.fecha);
        return (
            <div key={h.idhora_extra} className="ai-req" style={deEquipo ? undefined : { gridTemplateColumns: '1fr auto' }}>
                {deEquipo && <span className="ai-avatar">{iniciales(h.empleado || '?')}</span>}
                <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{nombre}</div>
                    <div className="ai-req-meta">
                        {deEquipo && <span>{fmtDia(h.fecha)}</span>}
                        {franja(h) && <span>{franja(h)}</span>}
                        <span>{formatearDuracion(h.minutos_estimados)} solicitados</span>
                        {h.minutos_aprobados != null && <span>{formatearDuracion(h.minutos_aprobados)} aprobados</span>}
                        {h.solicitante && <span>Pedida por {nombrePropio(h.solicitante)}</span>}
                        {enBandeja && !h.solicitante && <Pastilla color={TONO.suave}>La pidió el empleado</Pastilla>}
                        {(tab === 'mias' || vistaEquipo) && h.aprobador && <span>La aprueba {nombrePropio(h.aprobador)}</span>}
                    </div>
                    {h.motivo && <q className="ai-muted">{h.motivo}</q>}
                    <Tramos tramos={h.tramos} />
                    {h.cumplimiento && h.cumplimiento.estado !== 'programada' && (
                        <p style={{ fontSize: 12, marginTop: 4, color: categoriaDe(h) === 'no_cumplida' ? 'var(--danger)' : 'var(--text-muted)' }}>
                            {textoCumplimiento({ ...h.cumplimiento, minutos_aprobados: h.minutos_aprobados })}
                        </p>
                    )}
                    {h.estado === 'rechazada' && h.comentario_director && (
                        <p style={{ fontSize: 12, marginTop: 4, color: 'var(--danger)' }}>Motivo del rechazo: {h.comentario_director}</p>
                    )}

                    {aprobandoId === h.idhora_extra && (
                        <div style={{ marginTop: 8 }}>
                            <p className="ai-help" style={{ marginBottom: 6 }}>Ajusta la clasificación si hace falta; el total aprobado es la suma de los tramos.</p>
                            {tramosAjuste.map((t, i) => (
                                <div key={i} className="ai-row" style={{ marginBottom: 6, gap: 6, flexWrap: 'wrap' }}>
                                    <select className="ai-input" style={{ width: 210 }} value={t.clase} onChange={(e) => cambiarTramo(i, 'clase', e.target.value)} aria-label="Clase de la hora extra">
                                        {OPCIONES_CLASE.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                                    </select>
                                    <input type="number" min="1" className="ai-input" style={{ width: 90 }} value={t.minutos} onChange={(e) => cambiarTramo(i, 'minutos', e.target.value)} aria-label="Minutos" placeholder="min" />
                                    {tramosAjuste.length > 1 && (
                                        <button type="button" className="ai-icon-btn" onClick={() => setTramosAjuste((prev) => prev.filter((_, j) => j !== i))} aria-label="Quitar tramo"><X size={14} strokeWidth={1.75} /></button>
                                    )}
                                </div>
                            ))}
                            <div className="ai-row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                                <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => setTramosAjuste((prev) => [...prev, { clase: 'extras_diurnas', minutos: '' }])}><Plus size={14} strokeWidth={1.75} /> Clase</button>
                                <button type="button" className="ai-btn ai-btn--sm ai-btn--primary" onClick={() => confirmarAjuste(h.idhora_extra)} disabled={procesando === h.idhora_extra}>Confirmar</button>
                                <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => setAprobandoId(null)}>Cancelar</button>
                            </div>
                        </div>
                    )}
                    {rechazandoId === h.idhora_extra && (
                        <div className="ai-row" style={{ marginTop: 8 }}>
                            <input type="text" autoFocus className="ai-input" placeholder="Motivo del rechazo (obligatorio)" aria-required="true" value={comentarioRechazo} onChange={(e) => setComentarioRechazo(e.target.value)} />
                            <button type="button" className="ai-btn ai-btn--sm ai-btn--danger" onClick={() => confirmarRechazo(h.idhora_extra)} disabled={procesando === h.idhora_extra || !comentarioRechazo.trim()}>Confirmar</button>
                            <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => setRechazandoId(null)}>Cancelar</button>
                        </div>
                    )}
                </div>
                {enBandeja && h.estado === 'pendiente' && aprobandoId !== h.idhora_extra && rechazandoId !== h.idhora_extra ? (
                    <div className="ai-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                        <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => { setAprobandoId(null); setRechazandoId(h.idhora_extra); }}><X size={14} strokeWidth={1.75} /> Rechazar</button>
                        <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => abrirAjuste(h)}>Ajustar</button>
                        <button type="button" className="ai-btn ai-btn--sm ai-btn--primary" onClick={() => aprobar(h.idhora_extra)} disabled={procesando === h.idhora_extra}><Check size={14} strokeWidth={1.75} /> Aprobar</button>
                    </div>
                ) : (!enBandeja && (
                    <div className="ai-row" style={{ flexWrap: 'wrap', gap: 6, justifyContent: 'flex-end' }}>
                        <Pastilla color={CATEGORIAS[categoriaDe(h)]?.color || TONO.neutro} punto>{CATEGORIAS[categoriaDe(h)]?.singular || h.estado}</Pastilla>
                        {tab === 'mias' && h.estado === 'pendiente' && miFicha > 0 && Number(h.solicitante_users_company_id) === miFicha && (
                            <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => cancelar(h.idhora_extra)} disabled={procesando === h.idhora_extra}>
                                <X size={14} strokeWidth={1.75} /> Cancelar
                            </button>
                        )}
                    </div>
                ))}
            </div>
        );
    };

    return (
        <div className={incrustada ? undefined : 'ai-content'}>
            <EncabezadoVista
                icono={incrustada ? undefined : Clock3}
                titulo={incrustada ? 'Por aprobar y mi equipo' : 'Horas extra'}
                subtitulo={vistaEquipo ? `Tu equipo y tu centro de costo · las piden los jefes y las aprueba su director · solo consulta` : isDirectorOperaciones ? (autoaprobada ? 'Las solicitas para tu equipo y quedan aprobadas al enviarlas' : 'Las solicitas para tu equipo y las aprueba tu director') : 'Las solicita tu jefe y las aprueba su director'}
            >
                {vistaEquipo && <SelectorVistaEquipo />}
                {isDirectorOperaciones && !vistaEquipo && (
                    <>
                        {/* Masiva en Excel para todo el equipo (§91). */}
                        <button type="button" className="ai-monitor-btn" onClick={() => { setAviso(null); setModalExcel(true); }}>
                            <FileSpreadsheet size={15} strokeWidth={2} /> Solicitar en Excel
                        </button>
                        <button type="button" className="ai-monitor-btn" onClick={() => { setAviso(null); setModal(true); }}>
                            <Plus size={15} strokeWidth={2} /> Solicitar horas extra
                        </button>
                    </>
                )}
            </EncabezadoVista>

            {mensaje && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{mensaje}</p>}
            {aviso && (
                <div className="ai-row" role="status" style={{ background: 'var(--success-soft)', color: 'var(--success)', padding: '10px 14px', borderRadius: 'var(--radius-md)', marginBottom: 14 }}>
                    <Check size={16} strokeWidth={1.75} />
                    <span style={{ fontSize: 13 }}>{aviso}</span>
                </div>
            )}

            {/* Cada mosaico filtra la lista por su estado. */}
            <Mosaicos>
                {Object.entries(ICONO_CATEGORIA).map(([c, icono]) => (
                    <Mosaico key={c} color={CATEGORIAS[c].color} icono={icono} valor={kpis[c].n} label={CATEGORIAS[c].label}
                        detalle={kpis[c].n > 0 ? formatearMinutos(kpis[c].minutos) : null}
                        activo={estado === c} onClick={() => setEstado(c)} title={`Ver las ${CATEGORIAS[c].label.toLowerCase()}`} />
                ))}
            </Mosaicos>

            {vistaEquipo && (
                <BarraFiltros>
                    <CampoBusqueda value={busqueda} onChange={setBusqueda} placeholder="Buscar empleado..." />
                    <select className="ai-input ai-monitor-select" value={pedidaPor} onChange={(e) => setPedidaPor(e.target.value)} aria-label="Pedida por">
                        <option value="">Pedidas por todos ({solicitantes.length})</option>
                        {solicitantes.map((s) => <option key={s || 'sin'} value={s}>{s ? `Pedida por ${nombrePropio(s)}` : 'Del flujo anterior (la pidió el empleado)'}</option>)}
                    </select>
                </BarraFiltros>
            )}

            {tabs.length > 0 && (
                <BarraFiltros>
                    <div className="ai-seg" role="tablist" aria-label="Bandeja">
                        {tabs.map((t) => (
                            <span key={t.id} role="tab" tabIndex={0} aria-selected={tab === t.id} className={tab === t.id ? 'is-active' : ''}
                                style={{ cursor: 'pointer' }} onClick={() => setTab(t.id)}
                                onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') setTab(t.id); }}>
                                <t.icono size={14} strokeWidth={1.9} /> {t.label} <span className="ai-count">{t.count}</span>
                            </span>
                        ))}
                    </div>
                </BarraFiltros>
            )}

            {/* Aprobar todas (§93): solo en "Por aprobar" con pendientes, y con confirmación. */}
            {tab === 'bandeja' && estado === 'pendiente' && visibles.length > 1 && (
                <div className="ai-row" style={{ justifyContent: 'flex-end', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                    {confirmandoTodas ? (
                        <>
                            <span style={{ fontSize: 13 }}>
                                ¿Aprobar las <strong>{visibles.length}</strong> solicitudes
                                ({formatearDuracion(visibles.reduce((acc, h) => acc + (h.minutos_estimados || 0), 0))}) con la clasificación calculada?
                            </span>
                            <button type="button" className="ai-btn ai-btn--sm ai-btn--secondary" onClick={() => setConfirmandoTodas(false)} disabled={aprobandoTodas}>Cancelar</button>
                            <button type="button" className="ai-btn ai-btn--sm ai-btn--primary" onClick={aprobarTodas} disabled={aprobandoTodas}>
                                <Check size={14} strokeWidth={1.75} /> {aprobandoTodas ? 'Aprobando…' : 'Sí, aprobar todas'}
                            </button>
                        </>
                    ) : (
                        <button type="button" className="ai-btn ai-btn--sm ai-btn--primary"
                            onClick={() => { setAprobandoId(null); setRechazandoId(null); setAviso(null); setConfirmandoTodas(true); }}>
                            <CheckCheck size={14} strokeWidth={1.75} /> Aprobar todas ({visibles.length})
                        </button>
                    )}
                </div>
            )}

            {visibles.length === 0 ? (
                <VistaVacia icono={Clock3}>
                    {!deEquipo && estado === 'pendiente' && propias.length === 0
                        ? 'No tienes horas extra. Las solicita tu jefe y te llega un aviso cuando se aprueban.'
                        : 'No hay horas extra con este filtro.'}
                </VistaVacia>
            ) : (
                <PanelVista
                    icono={Clock3}
                    titulo={`${vistaEquipo ? 'Tu equipo y tu centro de costo' : isDirectorOperaciones ? (tab === 'bandeja' ? 'Por aprobar' : 'Mi equipo') : 'Mis horas extra'} · ${(CATEGORIAS[estado]?.label || '').toLowerCase()} (${visibles.length})`}
                >
                    {visibles.map(fila)}
                </PanelVista>
            )}

            {modalExcel && (
                <HorasExtraExcelModal
                    onClose={() => setModalExcel(false)}
                    onEnviada={async (data) => {
                        setModalExcel(false);
                        setTab('mias');
                        setEstado(data?.autoaprobada ? 'por_cumplir' : 'pendiente');
                        setAviso(data?.autoaprobada
                            ? `Se registraron y aprobaron ${data?.enviadas ?? 0} horas extra de ${data?.personas ?? 0} personas (${data?.horas ?? ''}).`
                            : `Se enviaron ${data?.enviadas ?? 0} horas extra de ${data?.personas ?? 0} personas (${data?.horas ?? ''})${data?.aprobador ? ` a ${nombrePropio(data.aprobador)}` : ''}. Te llegará un aviso cuando las responda.`);
                        await cargar();
                    }}
                />
            )}

            {modal && (
                <ModalSolicitud
                    autoaprobada={autoaprobada}
                    onCerrar={() => setModal(false)}
                    onEnviada={async (data) => {
                        setModal(false);
                        setTab('mias');
                        setEstado(data?.autoaprobada ? 'por_cumplir' : 'pendiente');
                        setAviso(data?.autoaprobada
                            ? 'Horas extra registradas y aprobadas.'
                            : `Solicitud enviada${data?.aprobador ? ` a ${nombrePropio(data.aprobador)}` : ''}. Te llegará un aviso cuando la responda.`);
                        await cargar();
                    }}
                />
            )}
        </div>
    );
};

export default HorasExtra;
