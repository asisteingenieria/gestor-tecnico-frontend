import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, X, FileSpreadsheet, Users, CalendarCheck, Moon, CalendarX, CalendarDays, Loader2, History, Download, SearchX } from 'lucide-react';
import { financieraService, workforceHorarioService } from '../../services/api';
import CargarMallaModal from '../asistencia/CargarMallaModal';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, PanelVista, Pastilla, CargandoVista, TONO } from '../ui';

// Horarios de Workforce (backend claude/modulo recursoshumanos.md §67): la semana de los empleados de una campaña y
// centro de costo, con quién asignó cada horario y cuándo; asigna a mano (varias personas y días) o con la malla en
// Excel, y edita un horario ya asignado. Solo de hoy en adelante; no borra.
// Rendimiento (§68): se carga una campaña a la vez —la primera al entrar— y se pasa con Anterior / Siguiente; el Excel
// sí puede traer todas las campañas.

const DIAS_SEMANA = [
    { valor: 1, label: 'L' }, { valor: 2, label: 'M' }, { valor: 3, label: 'X' },
    { valor: 4, label: 'J' }, { valor: 5, label: 'V' }, { valor: 6, label: 'S' }, { valor: 7, label: 'D' }
];
const DIAS_LABEL = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MODALIDADES = [{ valor: 'presencial', label: 'Presencial' }, { valor: 'virtual', label: 'Virtual' }];

const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const sumarDias = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const lunesDe = (iso) => { const dow = new Date(`${iso}T12:00:00Z`).getUTCDay(); return sumarDias(iso, dow === 0 ? -6 : 1 - dow); };
const hhmm = (t) => (t ? String(t).slice(0, 5) : '');
const clave = (id, fecha) => `${id}_${String(fecha).slice(0, 10)}`;
const fechaLarga = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
// Instante UTC del servidor → fecha y hora de Bogotá.
const instante = (v) => (v ? new Date(v).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }) : null);
const mensajeError = (err, porDefecto) => {
    const d = err?.response?.data;
    return [d?.message || porDefecto, ...(Array.isArray(d?.errores) ? d.errores : [])].join(' · ');
};

const TURNO_VACIO = { es_descanso: false, hora_entrada: '08:00', hora_salida: '17:00', minutos_almuerzo: 60, modalidad: '', notas: '' };

/** Campos del turno: descanso o entrada/salida/almuerzo, más modalidad y nota. */
const CamposTurno = ({ valor, onChange }) => (
    <>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" checked={valor.es_descanso} onChange={(e) => onChange({ ...valor, es_descanso: e.target.checked })} />
            Día de descanso
        </label>
        {!valor.es_descanso && (
            <div className="ai-form-grid">
                <div className="ai-field">
                    <label className="ai-label">Entrada <em>*</em></label>
                    <input type="time" required className="ai-input" value={valor.hora_entrada} onChange={(e) => onChange({ ...valor, hora_entrada: e.target.value })} />
                </div>
                <div className="ai-field">
                    <label className="ai-label">Salida <em>*</em></label>
                    <input type="time" required className="ai-input" value={valor.hora_salida} onChange={(e) => onChange({ ...valor, hora_salida: e.target.value })} />
                </div>
                <div className="ai-field">
                    <label className="ai-label">Almuerzo (min)</label>
                    <input type="number" min="0" max="180" className="ai-input" value={valor.minutos_almuerzo} onChange={(e) => onChange({ ...valor, minutos_almuerzo: e.target.value })} />
                </div>
                <div className="ai-field">
                    <label className="ai-label">Modalidad</label>
                    <select className="ai-input" value={valor.modalidad} onChange={(e) => onChange({ ...valor, modalidad: e.target.value })}>
                        <option value="">La del contrato</option>
                        {MODALIDADES.map((m) => <option key={m.valor} value={m.valor}>{m.label}</option>)}
                    </select>
                </div>
            </div>
        )}
        <div className="ai-field">
            <label className="ai-label">Nota</label>
            <input className="ai-input" maxLength={200} value={valor.notas} placeholder="Opcional" onChange={(e) => onChange({ ...valor, notas: e.target.value })} />
        </div>
    </>
);

/** Cuerpo del turno para la API. */
const cuerpoTurno = (t) => ({
    es_descanso: Boolean(t.es_descanso),
    ...(t.es_descanso ? {} : { hora_entrada: t.hora_entrada, hora_salida: t.hora_salida, minutos_almuerzo: Number(t.minutos_almuerzo) || 0 }),
    ...(t.modalidad ? { modalidad: t.modalidad } : {}),
    ...(t.notas?.trim() ? { notas: t.notas.trim() } : {})
});

const textoTurno = (h) => (h.es_libre ? 'Libre' : h.es_descanso ? 'Descanso' : `${hhmm(h.hora_entrada)}–${hhmm(h.hora_salida)}`);

const HorariosWorkforce = () => {
    const [campanias, setCampanias] = useState([]);
    const [campaniaId, setCampaniaId] = useState('');
    const [centros, setCentros] = useState([]);
    const [centroId, setCentroId] = useState('');
    const [semana, setSemana] = useState(() => lunesDe(hoyBogota()));
    const [datos, setDatos] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busqueda, setBusqueda] = useState('');
    const [mensaje, setMensaje] = useState(null);
    const [celda, setCelda] = useState(null); // { empleado, fecha, horario }
    const [formCelda, setFormCelda] = useState(TURNO_VACIO);
    const [guardando, setGuardando] = useState(false);
    const [errorModal, setErrorModal] = useState(null);
    const [modalAsignar, setModalAsignar] = useState(false);
    const [asignacion, setAsignacion] = useState({ empleados: [], desde: '', hasta: '', dias_semana: [1, 2, 3, 4, 5, 6, 7], ...TURNO_VACIO });
    const [buscarEmpleado, setBuscarEmpleado] = useState('');
    const [modalMalla, setModalMalla] = useState(false);
    // Malla (§69): el centro de costo se elige dentro del modal y se ve la lista de personas que trae la plantilla.
    const [centroMalla, setCentroMalla] = useState('');
    const [personasMalla, setPersonasMalla] = useState({ cargando: false, lista: [], error: null });
    const [modalExcel, setModalExcel] = useState(false);
    // Sin horario (§70): filtro de la grilla y vista de todas las campañas con quién no tiene horario.
    const [soloSinHorario, setSoloSinHorario] = useState(false);
    const [modalSin, setModalSin] = useState(false);
    const [sin, setSin] = useState({ desde: '', hasta: '', campania: '', centro: '', q: '', soloSinNinguno: false });
    const [sinDatos, setSinDatos] = useState({ cargando: false, datos: null, error: null });
    // Al saltar desde "Sin horario" a una campaña, el centro y la búsqueda se aplican después de que cargue.
    const pendiente = useRef(null);
    const [excel, setExcel] = useState({ desde: '', hasta: '', todas: false });
    const [descargando, setDescargando] = useState(false);

    const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => sumarDias(semana, i)), [semana]);
    const hoy = datos?.hoy || hoyBogota();

    // Al entrar se abre la primera campaña (orden alfabético, como llegan del servidor).
    useEffect(() => {
        financieraService.getCampanias()
            .then(({ data }) => {
                const lista = data.filter((c) => c.idcampania != null);
                setCampanias(lista);
                if (lista.length) setCampaniaId(String(lista[0].idcampania)); else setLoading(false);
            })
            .catch(() => { setCampanias([]); setLoading(false); });
    }, []);
    useEffect(() => {
        setCentroId(pendiente.current?.centro ?? '');
        setBusqueda(pendiente.current?.busqueda ?? '');
        pendiente.current = null;
        if (!campaniaId) return;
        workforceHorarioService.getCentros(campaniaId).then(({ data }) => setCentros(data)).catch(() => setCentros([]));
    }, [campaniaId]);
    const indiceCampania = campanias.findIndex((c) => String(c.idcampania) === campaniaId);
    const irACampania = (delta) => {
        const siguiente = campanias[indiceCampania + delta];
        if (siguiente) setCampaniaId(String(siguiente.idcampania));
    };

    const cargar = useCallback(async () => {
        if (!campaniaId) return;
        setLoading(true);
        try {
            const { data } = await workforceHorarioService.getHorarios({
                desde: dias[0], hasta: dias[6],
                ...(campaniaId ? { campania_id: campaniaId } : {}),
                ...(centroId !== '' ? { centro_costo_id: centroId } : {})
            });
            setDatos(data);
        } catch (err) {
            setMensaje({ tipo: 'error', texto: mensajeError(err, 'No se pudieron cargar los horarios') });
            setDatos({ empleados: [], horarios: [] });
        } finally {
            setLoading(false);
        }
    }, [dias, campaniaId, centroId]);
    useEffect(() => { cargar(); }, [cargar]);

    const mapa = useMemo(() => Object.fromEntries((datos?.horarios ?? []).map((h) => [clave(h.users_company_id, h.fecha), h])), [datos]);
    const empleados = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return (datos?.empleados ?? [])
            .filter((e) => !q || (e.nombre_propio || '').toLowerCase().includes(q) || String(e.numero_identificacion || '').includes(q))
            .filter((e) => !soloSinHorario || dias.some((f) => !mapa[clave(e.users_company_id, f)]));
    }, [datos, busqueda, soloSinHorario, dias, mapa]);
    const grupos = useMemo(() => {
        const m = new Map();
        for (const e of empleados) {
            const k = e.centro_costo || 'Sin centro de costo';
            if (!m.has(k)) m.set(k, []);
            m.get(k).push(e);
        }
        return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
    }, [empleados]);

    const celdas = empleados.flatMap((e) => dias.map((f) => mapa[clave(e.users_company_id, f)]));
    const totales = {
        personas: empleados.length,
        turnos: celdas.filter((h) => h && !h.es_descanso).length,
        descansos: celdas.filter((h) => h?.es_descanso).length,
        sinHorario: celdas.filter((h) => !h).length
    };

    const abrirCelda = (empleado, fecha) => {
        const horario = mapa[clave(empleado.users_company_id, fecha)] || null;
        setErrorModal(null);
        setFormCelda(horario ? {
            es_descanso: Boolean(horario.es_descanso), hora_entrada: horario.es_descanso ? '08:00' : hhmm(horario.hora_entrada),
            hora_salida: horario.es_descanso ? '17:00' : hhmm(horario.hora_salida), minutos_almuerzo: horario.minutos_almuerzo ?? 0,
            modalidad: horario.modalidad || '', notas: horario.notas || ''
        } : TURNO_VACIO);
        setCelda({ empleado, fecha, horario });
    };

    const guardarCelda = async (ev) => {
        ev.preventDefault();
        setGuardando(true);
        setErrorModal(null);
        try {
            const cuerpo = cuerpoTurno(formCelda);
            if (celda.horario) {
                await workforceHorarioService.actualizar(celda.horario.idhorario_asignado, { ...cuerpo, modalidad: formCelda.modalidad || null, notas: formCelda.notas.trim() });
            } else {
                await workforceHorarioService.asignar({ ...cuerpo, empleados: [celda.empleado.users_company_id], desde: celda.fecha, hasta: celda.fecha });
            }
            setMensaje({ tipo: 'ok', texto: `Horario de ${nombrePropio(celda.empleado.nombre_propio)} guardado` });
            setCelda(null);
            cargar();
        } catch (err) {
            setErrorModal(mensajeError(err, 'No se pudo guardar el horario'));
        } finally {
            setGuardando(false);
        }
    };

    const abrirAsignar = () => {
        const desde = semana > hoy ? semana : hoy;
        setAsignacion({ empleados: [], desde, hasta: sumarDias(semana, 6) < desde ? desde : sumarDias(semana, 6), dias_semana: [1, 2, 3, 4, 5, 6, 7], ...TURNO_VACIO });
        setBuscarEmpleado('');
        setErrorModal(null);
        setModalAsignar(true);
    };
    const candidatos = useMemo(() => {
        const q = buscarEmpleado.trim().toLowerCase();
        return (datos?.empleados ?? []).filter((e) => !q || (e.nombre_propio || '').toLowerCase().includes(q) || String(e.numero_identificacion || '').includes(q));
    }, [datos, buscarEmpleado]);
    const marcados = candidatos.filter((e) => asignacion.empleados.includes(e.users_company_id)).length;
    const alternarTodos = () => setAsignacion((a) => {
        const ids = candidatos.map((e) => e.users_company_id);
        const todos = ids.every((id) => a.empleados.includes(id));
        return { ...a, empleados: todos ? a.empleados.filter((id) => !ids.includes(id)) : [...new Set([...a.empleados, ...ids])] };
    });
    const alternar = (id) => setAsignacion((a) => ({ ...a, empleados: a.empleados.includes(id) ? a.empleados.filter((x) => x !== id) : [...a.empleados, id] }));
    const alternarDia = (d) => setAsignacion((a) => ({ ...a, dias_semana: a.dias_semana.includes(d) ? a.dias_semana.filter((x) => x !== d) : [...a.dias_semana, d].sort() }));

    const asignar = async (ev) => {
        ev.preventDefault();
        if (asignacion.empleados.length === 0) { setErrorModal('Elige al menos un empleado'); return; }
        setGuardando(true);
        setErrorModal(null);
        try {
            const { data } = await workforceHorarioService.asignar({
                ...cuerpoTurno(asignacion), empleados: asignacion.empleados, desde: asignacion.desde, hasta: asignacion.hasta, dias_semana: asignacion.dias_semana
            });
            setMensaje({ tipo: 'ok', texto: `Se asignaron ${data.horarios_asignados} horarios a ${data.personas} persona${data.personas === 1 ? '' : 's'} (${data.dias} día${data.dias === 1 ? '' : 's'})` });
            setModalAsignar(false);
            cargar();
        } catch (err) {
            setErrorModal(mensajeError(err, 'No se pudo asignar el horario'));
        } finally {
            setGuardando(false);
        }
    };

    const nombreCampania = campanias.find((c) => String(c.idcampania) === campaniaId)?.nombre;
    const servicioMalla = useMemo(() => ({
        descargarPlantilla: (p) => workforceHorarioService.descargarPlantillaMalla({ ...p, ...(campaniaId ? { campania_id: campaniaId } : {}), ...(centroMalla !== '' ? { centro_costo_id: centroMalla } : {}) }),
        previsualizar: (archivo) => workforceHorarioService.previsualizarMalla(archivo),
        aplicar: (archivo) => workforceHorarioService.aplicarMalla(archivo)
    }), [campaniaId, centroMalla]);
    const abrirMalla = () => {
        setCentroMalla(centroId);
        setModalMalla(true);
    };
    // Las personas vigentes de la campaña y el centro elegidos en el modal: las mismas que trae la plantilla.
    useEffect(() => {
        if (!modalMalla || !campaniaId) return undefined;
        let vigente = true;
        const hoyLocal = hoyBogota();
        setPersonasMalla((p) => ({ ...p, cargando: true, error: null }));
        workforceHorarioService.getHorarios({ desde: hoyLocal, hasta: hoyLocal, campania_id: campaniaId, ...(centroMalla !== '' ? { centro_costo_id: centroMalla } : {}) })
            .then(({ data }) => vigente && setPersonasMalla({ cargando: false, lista: data.empleados || [], error: null }))
            .catch(() => vigente && setPersonasMalla({ cargando: false, lista: [], error: 'No se pudo cargar el listado de personas' }));
        return () => { vigente = false; };
    }, [modalMalla, campaniaId, centroMalla]);
    const nombreCentroMalla = centroMalla !== '' ? centros.find((c) => String(c.idcentro_costo) === centroMalla)?.nombre : null;
    const filtroMalla = (
        <div className="ai-stack" style={{ gap: 8, marginBottom: 10 }}>
            <div className="ai-row" style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <div>
                    <label className="ai-overline" style={{ display: 'block', marginBottom: 4 }}>Campaña</label>
                    <div style={{ fontSize: 13, fontWeight: 600, padding: '8px 0' }}>{nombreCampania ? primeraMayuscula(nombreCampania) : ''}</div>
                </div>
                <div style={{ flex: 1, minWidth: 220 }}>
                    <label className="ai-overline" style={{ display: 'block', marginBottom: 4 }}>Centro de costo</label>
                    <select className="ai-input" value={centroMalla} onChange={(e) => setCentroMalla(e.target.value)} aria-label="Centro de costo de la plantilla">
                        <option value="">Todos los centros de costo</option>
                        {centros.filter((c) => c.idcentro_costo != null).map((c) => <option key={c.idcentro_costo} value={c.idcentro_costo}>{c.nombre} ({c.empleados})</option>)}
                    </select>
                </div>
            </div>
            <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                <div style={{ padding: '6px 10px', fontSize: 12, fontWeight: 600, borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between' }}>
                    <span>Personas en la plantilla{nombreCentroMalla ? ` · ${nombreCentroMalla}` : ''}</span>
                    <span className="ai-muted">{personasMalla.cargando ? 'Cargando…' : `${personasMalla.lista.length} personas`}</span>
                </div>
                <div style={{ maxHeight: 200, overflowY: 'auto' }}>
                    {personasMalla.error ? <p style={{ color: 'var(--danger)', fontSize: 12, padding: '8px 10px' }}>{personasMalla.error}</p>
                        : !personasMalla.cargando && personasMalla.lista.length === 0 ? <p className="ai-muted" style={{ fontSize: 12, padding: '8px 10px' }}>No hay empleados vigentes con ese centro de costo.</p>
                        : (
                            <table className="ai-table" style={{ fontSize: 12, opacity: personasMalla.cargando ? 0.5 : 1 }}>
                                <thead><tr><th>Nombre</th><th>Cédula</th><th>Cargo</th><th>Centro de costo</th></tr></thead>
                                <tbody>
                                    {personasMalla.lista.map((e) => (
                                        <tr key={e.users_company_id}>
                                            <td>{nombrePropio(e.nombre_propio)}</td>
                                            <td className="ai-num">{e.numero_identificacion}</td>
                                            <td>{e.cargo}</td>
                                            <td>{e.centro_costo || 'Sin centro'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                </div>
            </div>
        </div>
    );
    const alcanceTexto = `${nombreCampania ? primeraMayuscula(nombreCampania) : 'todas las campañas'}${centroId !== '' ? ` · ${centros.find((c) => String(c.idcentro_costo) === centroId)?.nombre || ''}` : ''}`;
    const editable = celda && celda.fecha >= hoy;

    // ---- Sin horario (§70) ----
    const consultarSin = useCallback(async (filtro) => {
        setSinDatos((s) => ({ ...s, cargando: true, error: null }));
        try {
            const { data } = await workforceHorarioService.getSinHorario({ desde: filtro.desde, hasta: filtro.hasta });
            setSinDatos({ cargando: false, datos: data, error: null });
        } catch (err) {
            setSinDatos({ cargando: false, datos: null, error: err.response?.data?.message || 'No se pudo consultar quién no tiene horario' });
        }
    }, []);
    const abrirSin = () => {
        const filtro = { desde: dias[0], hasta: dias[6], campania: '', centro: '', q: '', soloSinNinguno: false };
        setSin(filtro);
        setModalSin(true);
        consultarSin(filtro);
    };
    const sinCampanias = sinDatos.datos?.campanias ?? [];
    const sinCentros = sin.campania === '' ? [] : (sinCampanias.find((c) => String(c.idcampania) === sin.campania)?.centros ?? []);
    const sinPersonas = useMemo(() => {
        const q = sin.q.trim().toLowerCase();
        return (sinDatos.datos?.personas ?? []).filter((x) =>
            (sin.campania === '' || String(x.idcampania) === sin.campania)
            && (sin.centro === '' || String(x.centro_costo_id) === sin.centro)
            && (!sin.soloSinNinguno || x.dias_con_horario === 0)
            && (!q || (x.nombre_propio || '').toLowerCase().includes(q) || String(x.numero_identificacion || '').includes(q)));
    }, [sinDatos, sin]);
    const sinFilasResumen = sin.campania === ''
        ? sinCampanias.map((c) => ({ clave: `c${c.idcampania}`, nombre: primeraMayuscula(c.campania), g: c, idcampania: c.idcampania, centro: '' }))
        : sinCentros.map((c) => ({ clave: `cc${c.centro_costo_id}`, nombre: c.centro_costo, g: c, idcampania: Number(sin.campania), centro: c.centro_costo_id == null ? '' : String(c.centro_costo_id) }));
    const verEnGrilla = ({ idcampania, centro = '', busqueda: q = '' }) => {
        if (idcampania == null) return;
        const id = String(idcampania);
        setSemana(lunesDe(sin.desde));
        setSoloSinHorario(true);
        setModalSin(false);
        if (id === campaniaId) {
            setCentroId(centro);
            setBusqueda(q);
        } else {
            pendiente.current = { centro, busqueda: q };
            setCampaniaId(id);
        }
    };

    const abrirExcel = () => {
        setExcel({ desde: dias[0], hasta: dias[6], todas: false });
        setErrorModal(null);
        setModalExcel(true);
    };
    const descargarExcel = async (ev) => {
        ev.preventDefault();
        setDescargando(true);
        setErrorModal(null);
        try {
            const respuesta = await workforceHorarioService.descargarExcel({
                desde: excel.desde, hasta: excel.hasta,
                ...(excel.todas ? {} : { campania_id: campaniaId, ...(centroId !== '' ? { centro_costo_id: centroId } : {}) })
            });
            guardarRespuesta(respuesta, `horarios_${excel.desde}_a_${excel.hasta}.xlsx`);
            setModalExcel(false);
        } catch (err) {
            setErrorModal(await mensajeDeErrorBlob(err, 'No se pudo descargar el Excel de horarios'));
        } finally {
            setDescargando(false);
        }
    };

    return (
        <div className="ai-scope">
            <div className="ai-content">
                <EncabezadoVista icono={CalendarClock} titulo="Horarios" subtitulo={`${primeraMayuscula(alcanceTexto)} · asigna y edita de hoy en adelante`}>
                    <button type="button" className="ai-monitor-btn" onClick={abrirSin} disabled={!campanias.length}>
                        <SearchX size={15} strokeWidth={2} /> Sin horario
                    </button>
                    <button type="button" className="ai-monitor-btn" onClick={abrirExcel} disabled={!campaniaId}>
                        <Download size={15} strokeWidth={2} /> Descargar Excel
                    </button>
                    <button type="button" className="ai-monitor-btn" onClick={abrirMalla} disabled={!campaniaId}>
                        <FileSpreadsheet size={15} strokeWidth={2} /> Cargar malla (Excel)
                    </button>
                    <button type="button" className="ai-monitor-btn ai-monitor-btn--primario" onClick={abrirAsignar} disabled={!datos?.empleados?.length}>
                        <CalendarClock size={15} strokeWidth={2} /> Asignar horario
                    </button>
                </EncabezadoVista>

                {mensaje && <div style={{ marginBottom: 12 }}><Pastilla color={mensaje.tipo === 'ok' ? TONO.exito : TONO.peligro} punto>{mensaje.texto}</Pastilla></div>}

                <Mosaicos>
                    <Mosaico color={TONO.info} icono={Users} valor={totales.personas} label="Personas" />
                    <Mosaico color={TONO.exito} icono={CalendarCheck} valor={totales.turnos} label="Turnos esta semana" />
                    <Mosaico color="descanso" icono={Moon} valor={totales.descansos} label="Descansos" />
                    <Mosaico color={totales.sinHorario > 0 ? 'no_llego' : TONO.suave} icono={CalendarX} valor={totales.sinHorario} label="Días sin horario" />
                </Mosaicos>

                <BarraFiltros>
                    <div className="ai-datenav">
                        <button type="button" className="ai-icon-btn" onClick={() => setSemana((s) => sumarDias(s, -7))} aria-label="Semana anterior"><ChevronLeft size={16} strokeWidth={1.75} /></button>
                        <b>{DIAS_LABEL[0]} {dias[0].slice(8, 10)}/{dias[0].slice(5, 7)} – {DIAS_LABEL[6]} {dias[6].slice(8, 10)}/{dias[6].slice(5, 7)} {dias[6].slice(0, 4)}</b>
                        <button type="button" className="ai-icon-btn" onClick={() => setSemana((s) => sumarDias(s, 7))} aria-label="Semana siguiente"><ChevronRight size={16} strokeWidth={1.75} /></button>
                    </div>
                    <div className="ai-row" style={{ gap: 6, alignItems: 'center' }}>
                        <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => irACampania(-1)} disabled={loading || indiceCampania <= 0} aria-label="Campaña anterior">
                            <ChevronLeft size={15} strokeWidth={2} /> Anterior
                        </button>
                        <select className="ai-input ai-monitor-select" value={campaniaId} onChange={(e) => setCampaniaId(e.target.value)} aria-label="Campaña">
                            {campanias.map((c) => <option key={c.idcampania} value={c.idcampania}>{primeraMayuscula(c.nombre)} ({c.empleados})</option>)}
                        </select>
                        <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => irACampania(1)} disabled={loading || indiceCampania < 0 || indiceCampania >= campanias.length - 1} aria-label="Campaña siguiente">
                            Siguiente <ChevronRight size={15} strokeWidth={2} />
                        </button>
                        {campanias.length > 0 && <span className="ai-muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>Campaña {indiceCampania + 1} de {campanias.length}</span>}
                    </div>
                    <select className="ai-input ai-monitor-select" value={centroId} onChange={(e) => setCentroId(e.target.value)} aria-label="Centro de costo">
                        <option value="">Todos los centros de costo</option>
                        {centros.filter((c) => c.idcentro_costo != null).map((c) => <option key={c.idcentro_costo} value={c.idcentro_costo}>{c.nombre} ({c.empleados})</option>)}
                    </select>
                    <CampoBusqueda value={busqueda} onChange={setBusqueda} placeholder="Buscar por nombre o cédula..." />
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                        <input type="checkbox" checked={soloSinHorario} onChange={(e) => setSoloSinHorario(e.target.checked)} />
                        Solo personas sin horario
                    </label>
                </BarraFiltros>

                {loading ? <CargandoVista /> : !campaniaId ? null : (
                    <PanelVista icono={CalendarDays} titulo="Semana" extra={<span style={{ fontSize: 12, color: 'var(--mon-head-ink)', opacity: 0.85 }}>Clic en un día: quién lo asignó, cuándo, y editar</span>}>
                        <div className="ai-panel-body" style={{ overflowX: 'auto', paddingTop: 0 }}>
                            <table className="ai-week">
                                <thead>
                                    <tr>
                                        <th>Empleado</th>
                                        {dias.map((f, i) => <th key={f} className={f === hoy ? 'is-today' : ''}>{DIAS_LABEL[i]}<small>{f.slice(8, 10)}/{f.slice(5, 7)}</small></th>)}
                                    </tr>
                                </thead>
                                <tbody>
                                    {grupos.map(([centro, lista]) => (
                                        <React.Fragment key={centro}>
                                            <tr><td colSpan={8} className="ai-monitor-grupo">{centro}<span className="ai-monitor-grupo-n"> · {lista.length} persona{lista.length === 1 ? '' : 's'}</span></td></tr>
                                            {lista.map((e) => (
                                                <tr key={e.users_company_id}>
                                                    <td style={{ fontWeight: 600 }}>
                                                        {nombrePropio(e.nombre_propio)}
                                                        <div className="ai-muted" style={{ fontSize: 11, fontWeight: 400 }}>CC {e.numero_identificacion}{e.cargo ? ` · ${primeraMayuscula(e.cargo)}` : ''}</div>
                                                    </td>
                                                    {dias.map((f) => {
                                                        const h = mapa[clave(e.users_company_id, f)];
                                                        const estilo = h && !h.es_descanso ? { background: 'var(--cat-operacion-soft)', color: 'var(--cat-operacion)', border: 0 } : {};
                                                        return (
                                                            <td key={f} className={f === hoy ? 'is-today' : ''}>
                                                                <button type="button" className={`ai-sh${!h || h.es_descanso ? ' ai-sh--off' : ''}`} style={{ width: '100%', cursor: 'pointer', ...estilo }}
                                                                    onClick={() => abrirCelda(e, f)} title={h ? `Asignado por ${h.asignado_por || 'sin registro'}${h.asignado_en ? ` el ${instante(h.asignado_en)}` : ''}` : 'Sin horario'}>
                                                                    {h ? textoTurno(h) : '—'}
                                                                    {h && !h.es_descanso && <small>{h.modalidad === 'virtual' ? 'Virtual' : h.minutos_almuerzo ? `Alm. ${h.minutos_almuerzo} min` : ''}{h.modificado_en ? ' · editado' : ''}</small>}
                                                                </button>
                                                            </td>
                                                        );
                                                    })}
                                                </tr>
                                            ))}
                                        </React.Fragment>
                                    ))}
                                    {grupos.length === 0 && <tr><td colSpan={8} className="ai-muted" style={{ textAlign: 'center', padding: 20 }}>No hay empleados vigentes con este filtro.</td></tr>}
                                </tbody>
                            </table>
                        </div>
                    </PanelVista>
                )}

                {celda && (
                    <div className="ai-overlay" onClick={() => !guardando && setCelda(null)}>
                        <div className="ai-modal" style={{ maxWidth: 560 }} onClick={(ev) => ev.stopPropagation()}>
                            <div className="ai-modal-head">
                                <span className="ai-modal-icon"><CalendarClock size={20} strokeWidth={1.75} /></span>
                                <div>
                                    <h3 className="ai-modal-title">{nombrePropio(celda.empleado.nombre_propio)}</h3>
                                    <p className="ai-modal-sub">CC {celda.empleado.numero_identificacion} · {fechaLarga(celda.fecha)}</p>
                                </div>
                                <button type="button" className="ai-icon-btn" onClick={() => setCelda(null)} disabled={guardando} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                            </div>
                            <form onSubmit={guardarCelda}>
                                <div className="ai-modal-body ai-stack">
                                    {celda.horario ? (
                                        <div style={{ padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontSize: 13 }}>
                                            <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}><History size={14} /> Turno actual: {textoTurno(celda.horario)}
                                                {!celda.horario.es_descanso && <span className="ai-muted" style={{ fontWeight: 400 }}>· almuerzo {celda.horario.minutos_almuerzo} min{celda.horario.modalidad ? ` · ${primeraMayuscula(celda.horario.modalidad)}` : ''}</span>}
                                            </div>
                                            <div style={{ marginTop: 6 }}>
                                                Asignado por <b>{celda.horario.asignado_por || 'sin registro'}</b>
                                                {celda.horario.asignado_en ? <> el <b>{instante(celda.horario.asignado_en)}</b></> : <span className="ai-muted"> (sin registro de la hora: se asignó antes de que se guardara)</span>}
                                            </div>
                                            {celda.horario.modificado_en && (
                                                <div style={{ marginTop: 4 }}>Editado por <b>{celda.horario.modificado_por || 'sin registro'}</b> el <b>{instante(celda.horario.modificado_en)}</b></div>
                                            )}
                                            {celda.horario.plantilla && <div className="ai-muted" style={{ marginTop: 4 }}>Plantilla: {celda.horario.plantilla}</div>}
                                            {celda.horario.notas && <div className="ai-muted" style={{ marginTop: 4 }}>Nota: {celda.horario.notas}</div>}
                                        </div>
                                    ) : <p className="ai-muted" style={{ fontSize: 13 }}>Este día no tiene horario asignado.</p>}
                                    {editable
                                        ? <CamposTurno valor={formCelda} onChange={setFormCelda} />
                                        : <p className="ai-muted" style={{ fontSize: 13 }}>Es un día que ya pasó: solo se asignan y editan horarios de hoy en adelante.</p>}
                                    {errorModal && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errorModal}</p>}
                                </div>
                                <div className="ai-modal-foot">
                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setCelda(null)} disabled={guardando}>Cerrar</button>
                                    {editable && (
                                        <button type="submit" className="ai-btn ai-btn--primary" disabled={guardando}>
                                            {guardando ? <Loader2 size={16} className="animate-spin" /> : null}
                                            {celda.horario ? 'Guardar cambios' : 'Asignar este día'}
                                        </button>
                                    )}
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {modalAsignar && (
                    <div className="ai-overlay" onClick={() => !guardando && setModalAsignar(false)}>
                        <div className="ai-modal" onClick={(ev) => ev.stopPropagation()}>
                            <div className="ai-modal-head">
                                <span className="ai-modal-icon"><CalendarClock size={20} strokeWidth={1.75} /></span>
                                <div>
                                    <h3 className="ai-modal-title">Asignar horario</h3>
                                    <p className="ai-modal-sub">{primeraMayuscula(alcanceTexto)}. Reemplaza el turno que ya tuvieran esos días.</p>
                                </div>
                                <button type="button" className="ai-icon-btn" onClick={() => setModalAsignar(false)} disabled={guardando} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                            </div>
                            <form onSubmit={asignar}>
                                <div className="ai-modal-body ai-stack" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
                                    <div className="ai-form-grid">
                                        <div className="ai-field">
                                            <label className="ai-label">Desde <em>*</em></label>
                                            <input type="date" required className="ai-input" value={asignacion.desde} min={hoy} onChange={(e) => setAsignacion({ ...asignacion, desde: e.target.value })} />
                                        </div>
                                        <div className="ai-field">
                                            <label className="ai-label">Hasta <em>*</em></label>
                                            <input type="date" required className="ai-input" value={asignacion.hasta} min={asignacion.desde || hoy} onChange={(e) => setAsignacion({ ...asignacion, hasta: e.target.value })} />
                                        </div>
                                    </div>
                                    <div className="ai-field">
                                        <label className="ai-label">Días de la semana</label>
                                        <div className="ai-days">
                                            {DIAS_SEMANA.map((d) => (
                                                <span key={d.valor} className={asignacion.dias_semana.includes(d.valor) ? 'is-on' : ''} style={{ cursor: 'pointer' }} onClick={() => alternarDia(d.valor)}>{d.label}</span>
                                            ))}
                                        </div>
                                    </div>
                                    <CamposTurno valor={asignacion} onChange={(v) => setAsignacion({ ...asignacion, ...v })} />
                                    <div className="ai-field">
                                        <label className="ai-label">Empleados <em>*</em> ({asignacion.empleados.length} seleccionados)</label>
                                        <input className="ai-input" placeholder="Buscar por nombre o cédula..." value={buscarEmpleado} onChange={(e) => setBuscarEmpleado(e.target.value)} style={{ marginBottom: 6 }} />
                                        {candidatos.length > 0 && (
                                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, marginBottom: 6, cursor: 'pointer' }}>
                                                <input type="checkbox" checked={marcados === candidatos.length}
                                                    ref={(el) => { if (el) el.indeterminate = marcados > 0 && marcados < candidatos.length; }}
                                                    onChange={alternarTodos} />
                                                {buscarEmpleado.trim() ? `Seleccionar los ${candidatos.length} de la búsqueda` : `Seleccionar todos (${candidatos.length})`}
                                            </label>
                                        )}
                                        <div className="ai-checklist">
                                            {candidatos.map((e) => (
                                                <label key={e.users_company_id}>
                                                    <input type="checkbox" checked={asignacion.empleados.includes(e.users_company_id)} onChange={() => alternar(e.users_company_id)} />
                                                    {nombrePropio(e.nombre_propio)} <span className="ai-muted" style={{ fontSize: 12 }}>· {e.centro_costo || 'Sin centro'}</span>
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                    {errorModal && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errorModal}</p>}
                                </div>
                                <div className="ai-modal-foot">
                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setModalAsignar(false)} disabled={guardando}>Cancelar</button>
                                    <button type="submit" className="ai-btn ai-btn--primary" disabled={guardando || asignacion.empleados.length === 0}>
                                        {guardando ? <Loader2 size={16} className="animate-spin" /> : null} Asignar
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {modalSin && (
                    <div className="ai-overlay" onClick={() => setModalSin(false)}>
                        <div className="ai-modal ai-modal--lg" style={{ maxWidth: 1000, width: '95vw' }} onClick={(ev) => ev.stopPropagation()}>
                            <div className="ai-modal-head">
                                <span className="ai-modal-icon"><SearchX size={20} strokeWidth={1.75} /></span>
                                <div>
                                    <h3 className="ai-modal-title">¿Quién no tiene horario?</h3>
                                    <p className="ai-modal-sub">Empleados vigentes de todas las campañas con días sin turno, descanso ni libre en el rango. Máximo 31 días.</p>
                                </div>
                                <button type="button" className="ai-icon-btn" onClick={() => setModalSin(false)} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                            </div>
                            <div className="ai-modal-body ai-stack" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
                                <div className="ai-row" style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                                    <div>
                                        <label className="ai-label">Desde</label>
                                        <input type="date" className="ai-input" style={{ width: 150 }} value={sin.desde} onChange={(e) => e.target.value && setSin({ ...sin, desde: e.target.value })} />
                                    </div>
                                    <div>
                                        <label className="ai-label">Hasta</label>
                                        <input type="date" className="ai-input" style={{ width: 150 }} value={sin.hasta} min={sin.desde} max={sumarDias(sin.desde, 30)} onChange={(e) => e.target.value && setSin({ ...sin, hasta: e.target.value })} />
                                    </div>
                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={() => consultarSin(sin)} disabled={sinDatos.cargando || !sin.desde || !sin.hasta || sin.hasta < sin.desde}>
                                        {sinDatos.cargando ? <Loader2 size={16} className="animate-spin" /> : <SearchX size={16} />} Consultar
                                    </button>
                                    <div style={{ minWidth: 180 }}>
                                        <label className="ai-label">Campaña</label>
                                        <select className="ai-input" value={sin.campania} onChange={(e) => setSin({ ...sin, campania: e.target.value, centro: '' })}>
                                            <option value="">Todas las campañas</option>
                                            {sinCampanias.filter((c) => c.idcampania != null).map((c) => <option key={c.idcampania} value={c.idcampania}>{primeraMayuscula(c.campania)} ({c.sin_horario})</option>)}
                                        </select>
                                    </div>
                                    <div style={{ minWidth: 180 }}>
                                        <label className="ai-label">Centro de costo</label>
                                        <select className="ai-input" value={sin.centro} onChange={(e) => setSin({ ...sin, centro: e.target.value })} disabled={sin.campania === ''}>
                                            <option value="">Todos los centros</option>
                                            {sinCentros.filter((c) => c.centro_costo_id != null).map((c) => <option key={c.centro_costo_id} value={c.centro_costo_id}>{c.centro_costo} ({c.sin_horario})</option>)}
                                        </select>
                                    </div>
                                </div>

                                {sinDatos.error && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{sinDatos.error}</p>}
                                {sinDatos.cargando && !sinDatos.datos && <CargandoVista />}
                                {sinDatos.datos && (
                                    <>
                                        <div className="ai-row" style={{ gap: 8, flexWrap: 'wrap', opacity: sinDatos.cargando ? 0.5 : 1 }}>
                                            <Pastilla color={TONO.info}>{sinDatos.datos.totales.empleados} empleados vigentes</Pastilla>
                                            <Pastilla color={sinDatos.datos.totales.sin_horario ? TONO.peligro : TONO.exito} punto>{sinDatos.datos.totales.sin_horario} con días sin horario</Pastilla>
                                            <Pastilla color={sinDatos.datos.totales.sin_ningun_horario ? TONO.peligro : TONO.exito}>{sinDatos.datos.totales.sin_ningun_horario} sin ningún horario</Pastilla>
                                            <Pastilla color={TONO.suave}>{sinDatos.datos.totales.dias_sin_horario} días sin horario</Pastilla>
                                        </div>

                                        <div style={{ fontWeight: 600, fontSize: 14 }}>{sin.campania === '' ? 'Por campaña' : 'Por centro de costo'}</div>
                                        <div style={{ overflowX: 'auto', flexShrink: 0 }}>
                                            <table className="ai-table" style={{ fontSize: 13 }}>
                                                <thead><tr><th>{sin.campania === '' ? 'Campaña' : 'Centro de costo'}</th><th className="ai-num">Empleados</th><th className="ai-num">Con días sin horario</th><th className="ai-num">Sin ningún horario</th><th className="ai-num">Días sin horario</th><th /></tr></thead>
                                                <tbody>
                                                    {sinFilasResumen.map((f) => (
                                                        <tr key={f.clave} style={f.g.sin_horario ? undefined : { opacity: 0.55 }}>
                                                            <td>{f.nombre}</td>
                                                            <td className="ai-num">{f.g.empleados}</td>
                                                            <td className="ai-num" style={{ fontWeight: f.g.sin_horario ? 700 : 400, color: f.g.sin_horario ? 'var(--danger)' : undefined }}>{f.g.sin_horario}</td>
                                                            <td className="ai-num">{f.g.sin_ningun_horario}</td>
                                                            <td className="ai-num">{f.g.dias_sin_horario}</td>
                                                            <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                                                                {sin.campania === '' && f.idcampania != null && f.g.sin_horario > 0 && (
                                                                    <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => setSin({ ...sin, campania: String(f.idcampania), centro: '' })}>Centros</button>
                                                                )}{' '}
                                                                {f.idcampania != null && f.g.sin_horario > 0 && (
                                                                    <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => verEnGrilla({ idcampania: f.idcampania, centro: f.centro })}>Ver</button>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>

                                        <div className="ai-row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                                            <div style={{ fontWeight: 600, fontSize: 14 }}>Personas sin horario ({sinPersonas.length})</div>
                                            <div className="ai-row" style={{ gap: 10, alignItems: 'center' }}>
                                                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                                                    <input type="checkbox" checked={sin.soloSinNinguno} onChange={(e) => setSin({ ...sin, soloSinNinguno: e.target.checked })} />
                                                    Solo sin ningún horario
                                                </label>
                                                <CampoBusqueda value={sin.q} onChange={(q) => setSin({ ...sin, q })} placeholder="Buscar persona por nombre o cédula..." />
                                            </div>
                                        </div>
                                        <div style={{ overflowX: 'auto', maxHeight: 320, overflowY: 'auto', flexShrink: 0 }}>
                                            {sinPersonas.length === 0 ? <p className="ai-muted" style={{ fontSize: 13 }}>Nadie sin horario con ese filtro.</p> : (
                                                <table className="ai-table" style={{ fontSize: 13 }}>
                                                    <thead><tr><th>Nombre</th><th>Cédula</th><th>Cargo</th><th>Campaña</th><th>Centro de costo</th><th className="ai-num">Días sin horario</th><th /></tr></thead>
                                                    <tbody>
                                                        {sinPersonas.map((x) => (
                                                            <tr key={x.users_company_id}>
                                                                <td>{nombrePropio(x.nombre_propio)}</td>
                                                                <td className="ai-num">{x.numero_identificacion}</td>
                                                                <td>{x.cargo}</td>
                                                                <td>{primeraMayuscula(x.campania)}</td>
                                                                <td>{x.centro_costo}</td>
                                                                <td className="ai-num" style={{ color: x.dias_con_horario === 0 ? 'var(--danger)' : undefined, fontWeight: 600 }}>{x.dias_sin_horario} de {x.dias_con_horario + x.dias_sin_horario}</td>
                                                                <td style={{ textAlign: 'right' }}>
                                                                    {x.idcampania != null && (
                                                                        <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => verEnGrilla({ idcampania: x.idcampania, centro: x.centro_costo_id == null ? '' : String(x.centro_costo_id), busqueda: String(x.numero_identificacion || '') })}>Ver</button>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {modalExcel && (
                    <div className="ai-overlay" onClick={() => !descargando && setModalExcel(false)}>
                        <div className="ai-modal ai-modal--sm" onClick={(ev) => ev.stopPropagation()}>
                            <div className="ai-modal-head">
                                <span className="ai-modal-icon"><Download size={20} strokeWidth={1.75} /></span>
                                <div>
                                    <h3 className="ai-modal-title">Descargar horarios en Excel</h3>
                                    <p className="ai-modal-sub">Una fila por persona y día, con quién asignó y editó cada día y cuándo. Máximo 31 días.</p>
                                </div>
                                <button type="button" className="ai-icon-btn" onClick={() => setModalExcel(false)} disabled={descargando} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                            </div>
                            <form onSubmit={descargarExcel}>
                                <div className="ai-modal-body ai-stack">
                                    <div className="ai-form-grid">
                                        <div className="ai-field">
                                            <label className="ai-label">Desde <em>*</em></label>
                                            <input type="date" required className="ai-input" value={excel.desde} onChange={(e) => setExcel({ ...excel, desde: e.target.value })} />
                                        </div>
                                        <div className="ai-field">
                                            <label className="ai-label">Hasta <em>*</em></label>
                                            <input type="date" required className="ai-input" value={excel.hasta} min={excel.desde} max={excel.desde ? sumarDias(excel.desde, 30) : undefined} onChange={(e) => setExcel({ ...excel, hasta: e.target.value })} />
                                        </div>
                                    </div>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                                        <input type="radio" name="alcance-excel" checked={!excel.todas} onChange={() => setExcel({ ...excel, todas: false })} />
                                        {primeraMayuscula(alcanceTexto)}
                                    </label>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                                        <input type="radio" name="alcance-excel" checked={excel.todas} onChange={() => setExcel({ ...excel, todas: true })} />
                                        Todas las campañas
                                    </label>
                                    {errorModal && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errorModal}</p>}
                                </div>
                                <div className="ai-modal-foot">
                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setModalExcel(false)} disabled={descargando}>Cancelar</button>
                                    <button type="submit" className="ai-btn ai-btn--primary" disabled={descargando}>
                                        {descargando ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} {descargando ? 'Generando…' : 'Descargar'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {modalMalla && (
                    <CargarMallaModal
                        servicio={servicioMalla}
                        filtroPlantilla={filtroMalla}
                        textos={{
                            subtitulo: `Se aplica de hoy en adelante a los empleados vigentes del archivo y reemplaza el turno que ya tuvieran esos días. Cada persona debe sumar 42 horas por semana; el domingo va al 90 % y lo que pase de 42 h, solo trabajando el domingo sin descanso, al 115 %.`,
                            paso1: '1. Elige el centro de costo y las fechas, y descarga la plantilla',
                            paso1Detalle: 'Trae la cédula, el nombre, el cargo y el centro de costo de cada persona del listado de abajo, una fila por día. ',
                            equipo: 'Empleados', deEquipo: 'empleados', sinDias: 'Ningún empleado vigente tiene días de hoy en adelante en este archivo.',
                            todosDelEquipo: 'Todas las personas del archivo son empleados vigentes.',
                            omitidos: 'Estas personas están en el archivo pero no se les asigna nada: no están vigentes o no tienen ficha en RRHH.',
                            noACargo: 'Sin contrato vigente',
                            notaPlantillas: 'Los turnos se guardan sin plantilla.'
                        }}
                        onClose={() => setModalMalla(false)}
                        onAplicada={(r) => {
                            setModalMalla(false);
                            setMensaje({ tipo: 'ok', texto: `Malla aplicada: ${r.horarios_aplicados} horarios asignados` });
                            cargar();
                        }}
                    />
                )}
            </div>
        </div>
    );
};

export default HorariosWorkforce;
