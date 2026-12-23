import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, X, FileSpreadsheet, Users, CalendarCheck, Moon, CalendarX, CalendarDays, Loader2, History, Download, SearchX } from 'lucide-react';
import { financieraService, workforceHorarioService } from '../../services/api';
import CargarMallaModal from '../asistencia/CargarMallaModal';
import ModalSinHorario from '../asistencia/ModalSinHorario';
import { ModalVerificacion } from './VerificacionDias';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import ChipInhabilitado from '../asistencia/ChipInhabilitado';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { autoresDeHorarios, textoSubidoPor, detalleSubidoPor, textoDebeSubir } from '../../utils/subidoPor';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, PanelVista, Pastilla, CargandoVista, TONO } from '../ui';

// Horarios de Workforce (backend claude/modulo recursoshumanos.md §67): la semana de los empleados de una campaña y
// centro de costo, con quién asignó cada horario y cuándo; asigna a mano (varias personas y días) o con la malla en
// Excel, y edita un horario ya asignado; no borra. Desde §78 también días pasados, hasta 62 días atrás: cada día pasado
// que se guarda se recalcula (llegada, retraso, ausencia, descanso) y se muestra la verificación.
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

// Días hacia atrás que Workforce puede tocar (backend horarioWorkforce.MAX_DIAS_ATRAS, §78).
const MAX_DIAS_ATRAS = 62;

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
    // Malla de todas las campañas (§175): la misma plantilla de "Cargar malla", con todo el personal vigente.
    const [modalMallaTodas, setModalMallaTodas] = useState(false);
    const [mallaTodas, setMallaTodas] = useState({ desde: '', hasta: '' });
    // Sin horario (§70): filtro de la grilla y vista de todas las campañas con quién no tiene horario.
    const [soloSinHorario, setSoloSinHorario] = useState(false);
    const [modalSin, setModalSin] = useState(false);
    // Al saltar desde "Sin horario" a una campaña, el centro y la búsqueda se aplican después de que cargue.
    const pendiente = useRef(null);
    const [excel, setExcel] = useState({ desde: '', hasta: '', todas: false });
    const [descargando, setDescargando] = useState(false);
    // Resultado del recálculo de los días pasados (§78) después de guardar.
    const [verificacion, setVerificacion] = useState(null);

    const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => sumarDias(semana, i)), [semana]);
    const hoy = datos?.hoy || hoyBogota();
    const desdeMinimo = sumarDias(hoy, -MAX_DIAS_ATRAS);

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
    // Días en una novedad de RRHH (vacaciones, incapacidad…): no les falta horario (backend asistencia.md §161).
    const novedadDe = useMemo(() => {
        const porPersona = new Map();
        for (const n of datos?.novedades ?? []) {
            if (!porPersona.has(n.users_company_id)) porPersona.set(n.users_company_id, []);
            porPersona.get(n.users_company_id).push(n);
        }
        return (id, fecha) => (porPersona.get(id) ?? []).find((n) => fecha >= n.fecha_inicial && fecha <= n.fecha_final) ?? null;
    }, [datos]);
    const faltaHorario = (id, fecha) => !mapa[clave(id, fecha)] && !novedadDe(id, fecha);
    const empleados = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return (datos?.empleados ?? [])
            .filter((e) => !q || (e.nombre_propio || '').toLowerCase().includes(q) || String(e.numero_identificacion || '').includes(q))
            .filter((e) => !soloSinHorario || dias.some((f) => faltaHorario(e.users_company_id, f)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- faltaHorario sale de mapa y novedadDe
    }, [datos, busqueda, soloSinHorario, dias, mapa, novedadDe]);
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
    const sinHorario = empleados.reduce((acc, e) => acc + dias.filter((f) => faltaHorario(e.users_company_id, f)).length, 0);
    const totales = {
        personas: empleados.length,
        turnos: celdas.filter((h) => h && !h.es_descanso).length,
        descansos: celdas.filter((h) => h?.es_descanso).length,
        sinHorario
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
            const { data } = celda.horario
                ? await workforceHorarioService.actualizar(celda.horario.idhorario_asignado, { ...cuerpo, modalidad: formCelda.modalidad || null, notas: formCelda.notas.trim() })
                : await workforceHorarioService.asignar({ ...cuerpo, empleados: [celda.empleado.users_company_id], desde: celda.fecha, hasta: celda.fecha });
            setMensaje({ tipo: 'ok', texto: `Horario de ${nombrePropio(celda.empleado.nombre_propio)} guardado${data?.verificacion ? ' y asistencia de ese día recalculada' : ''}` });
            if (data?.verificacion) {
                // La edición no trae el nombre: se completa con el de la celda.
                const e = celda.empleado;
                setVerificacion({ ...data.verificacion, biometrico: data.biometrico || null, detalle: data.verificacion.detalle.map((d) => ({ ...d, nombre: d.nombre || e.nombre_propio, cedula: d.cedula || e.numero_identificacion })) });
            }
            setCelda(null);
            cargar();
        } catch (err) {
            setErrorModal(mensajeError(err, 'No se pudo guardar el horario'));
        } finally {
            setGuardando(false);
        }
    };

    const abrirAsignar = () => {
        // Por defecto la semana que se ve: desde hoy si está en curso, completa si ya pasó (hasta 62 días atrás).
        const finSemana = sumarDias(semana, 6);
        const desde = finSemana < hoy ? (semana < desdeMinimo ? desdeMinimo : semana) : (semana > hoy ? semana : hoy);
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
            setMensaje({
                tipo: 'ok',
                texto: `Se asignaron ${data.horarios_asignados} horarios a ${data.personas} persona${data.personas === 1 ? '' : 's'} (${data.dias} día${data.dias === 1 ? '' : 's'})`
                    + `${data.dias_antes_ingreso ? `; ${data.dias_antes_ingreso} días antes del ingreso no se asignaron` : ''}`
                    + `${data.verificacion ? `; ${data.verificacion.resumen.dias} días pasados recalculados` : ''}`
            });
            if (data.verificacion) setVerificacion({ ...data.verificacion, biometrico: data.biometrico || null });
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
    const editable = celda && celda.fecha >= desdeMinimo;
    const celdaPasada = celda && celda.fecha < hoy;

    // ---- Sin horario (§70): el modal es compartido con el Director de Tecnología (ModalSinHorario) ----
    const verEnGrilla = ({ idcampania, centro = '', persona, desde }) => {
        if (idcampania == null) return;
        const id = String(idcampania);
        const q = persona ? String(persona.numero_identificacion || '') : '';
        setSemana(lunesDe(desde));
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

    const abrirMallaTodas = () => {
        const desde = dias[0] < desdeMinimo ? desdeMinimo : dias[0];
        setMallaTodas({ desde, hasta: dias[6] < desde ? desde : dias[6] });
        setErrorModal(null);
        setModalMallaTodas(true);
    };
    const descargarMallaTodas = async (ev) => {
        ev.preventDefault();
        setDescargando(true);
        setErrorModal(null);
        try {
            const respuesta = await workforceHorarioService.descargarPlantillaMalla({ desde: mallaTodas.desde, hasta: mallaTodas.hasta });
            guardarRespuesta(respuesta, `malla_todas_las_campanias_${mallaTodas.desde}_a_${mallaTodas.hasta}.xlsx`);
            setModalMallaTodas(false);
        } catch (err) {
            setErrorModal(await mensajeDeErrorBlob(err, 'No se pudo descargar la malla de todas las campañas'));
        } finally {
            setDescargando(false);
        }
    };

    return (
        <div className="ai-scope">
            <div className="ai-content">
                <EncabezadoVista icono={CalendarClock} titulo="Horarios" subtitulo={`${primeraMayuscula(alcanceTexto)} · asigna y edita desde hace ${MAX_DIAS_ATRAS} días; los días pasados se recalculan al guardar`}>
                    <button type="button" className="ai-monitor-btn" onClick={() => setModalSin(true)} disabled={!campanias.length}>
                        <SearchX size={15} strokeWidth={2} /> Sin horario
                    </button>
                    <button type="button" className="ai-monitor-btn" onClick={abrirExcel} disabled={!campaniaId}>
                        <Download size={15} strokeWidth={2} /> Descargar Excel
                    </button>
                    <button type="button" className="ai-monitor-btn" onClick={abrirMallaTodas} disabled={!campanias.length}>
                        <Download size={15} strokeWidth={2} /> Mallas de todas las campañas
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
                                                        <ChipInhabilitado id={e.users_company_id} />
                                                        <div className="ai-muted" style={{ fontSize: 11, fontWeight: 400 }}>CC {e.numero_identificacion}{e.cargo ? ` · ${primeraMayuscula(e.cargo)}` : ''}</div>
                                                        {(() => {
                                                            // Quién subió los horarios de esta persona en la semana (§157).
                                                            const autores = autoresDeHorarios(dias.map((f) => mapa[clave(e.users_company_id, f)]));
                                                            // Y a quién le toca subir los días que faltan (§158), sin contar los días antes de su ingreso.
                                                            const ingreso = e.fecha_ingreso ? String(e.fecha_ingreso).slice(0, 10) : null;
                                                            const diasDebidos = dias.filter((f) => !ingreso || f >= ingreso);
                                                            const faltan = diasDebidos.filter((f) => faltaHorario(e.users_company_id, f)).length;
                                                            const debe = textoDebeSubir(e, faltan, diasDebidos.length);
                                                            return (
                                                                <>
                                                                    {autores.length > 0 && (
                                                                        <div style={{ fontSize: 11, fontWeight: 500, color: 'var(--primary)' }} title={detalleSubidoPor(autores)}>
                                                                            {textoSubidoPor(autores)}
                                                                        </div>
                                                                    )}
                                                                    {debe && (
                                                                        <div style={{ fontSize: 11, fontWeight: 500, color: debe.alerta ? 'var(--danger)' : 'var(--warning)' }}>
                                                                            {debe.texto}
                                                                        </div>
                                                                    )}
                                                                </>
                                                            );
                                                        })()}
                                                    </td>
                                                    {dias.map((f) => {
                                                        const h = mapa[clave(e.users_company_id, f)];
                                                        const novedad = h ? null : novedadDe(e.users_company_id, f);
                                                        const estilo = h && !h.es_descanso ? { background: 'var(--cat-operacion-soft)', color: 'var(--cat-operacion)', border: 0 } : {};
                                                        return (
                                                            <td key={f} className={f === hoy ? 'is-today' : ''}>
                                                                <button type="button" className={`ai-sh${!h || h.es_descanso ? ' ai-sh--off' : ''}`} style={{ width: '100%', cursor: 'pointer', ...estilo }}
                                                                    onClick={() => abrirCelda(e, f)} title={h ? `Asignado por ${h.asignado_por || 'sin registro'}${h.asignado_en ? ` el ${instante(h.asignado_en)}` : ''}` : novedad ? `${novedad.tipo} (novedad de RRHH): no necesita horario` : 'Sin horario'}>
                                                                    {h ? textoTurno(h) : novedad ? <span style={{ fontSize: 11 }}>{novedad.tipo}</span> : '—'}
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
                                    {editable && celdaPasada && (
                                        <p style={{ fontSize: 13, margin: 0, padding: '8px 10px', borderRadius: 'var(--radius-md)', background: 'var(--cat-operacion-soft)' }}>
                                            Es un día que ya pasó: al guardar se recalcula su asistencia (llegada, retraso, ausencia o descanso) y verás cómo quedó.
                                        </p>
                                    )}
                                    {editable
                                        ? <CamposTurno valor={formCelda} onChange={setFormCelda} />
                                        : <p className="ai-muted" style={{ fontSize: 13 }}>Este día tiene más de {MAX_DIAS_ATRAS} días: ya no se asigna ni se edita.</p>}
                                    {errorModal && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errorModal}</p>}
                                </div>
                                <div className="ai-modal-foot">
                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setCelda(null)} disabled={guardando}>Cerrar</button>
                                    {editable && (
                                        <button type="submit" className="ai-btn ai-btn--primary" disabled={guardando}>
                                            {guardando ? <Loader2 size={16} className="animate-spin" /> : null}
                                            {celda.horario ? (celdaPasada ? 'Guardar y recalcular' : 'Guardar cambios') : (celdaPasada ? 'Asignar y recalcular' : 'Asignar este día')}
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
                                            <input type="date" required className="ai-input" value={asignacion.desde} min={desdeMinimo} onChange={(e) => setAsignacion({ ...asignacion, desde: e.target.value })} />
                                        </div>
                                        <div className="ai-field">
                                            <label className="ai-label">Hasta <em>*</em></label>
                                            <input type="date" required className="ai-input" value={asignacion.hasta} min={asignacion.desde || desdeMinimo} onChange={(e) => setAsignacion({ ...asignacion, hasta: e.target.value })} />
                                        </div>
                                    </div>
                                    {asignacion.desde && asignacion.desde < hoy && (
                                        <p style={{ fontSize: 13, margin: 0, padding: '8px 10px', borderRadius: 'var(--radius-md)', background: 'var(--cat-operacion-soft)' }}>
                                            Incluye días pasados: al asignar se recalcula la asistencia de esos días y verás cómo quedó cada uno.
                                        </p>
                                    )}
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
                                        {guardando ? <Loader2 size={16} className="animate-spin" /> : null} {asignacion.desde && asignacion.desde < hoy ? 'Asignar y recalcular' : 'Asignar'}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                )}

                {modalSin && (
                    <ModalSinHorario
                        consultar={workforceHorarioService.getSinHorario}
                        desdeInicial={dias[0]}
                        hastaInicial={dias[6]}
                        onVer={verEnGrilla}
                        onClose={() => setModalSin(false)}
                    />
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

                {modalMallaTodas && (
                    <div className="ai-overlay" onClick={() => !descargando && setModalMallaTodas(false)}>
                        <div className="ai-modal ai-modal--sm" onClick={(ev) => ev.stopPropagation()}>
                            <div className="ai-modal-head">
                                <span className="ai-modal-icon"><FileSpreadsheet size={20} strokeWidth={1.75} /></span>
                                <div>
                                    <h3 className="ai-modal-title">Mallas de todas las campañas</h3>
                                    <p className="ai-modal-sub">La plantilla de la malla con todo el personal vigente de todas las campañas y los turnos que ya tienen. Se puede filtrar por centro de costo en Excel y volver a cargar con "Cargar malla". Máximo {MAX_DIAS_ATRAS} días, desde hace {MAX_DIAS_ATRAS} días.</p>
                                </div>
                                <button type="button" className="ai-icon-btn" onClick={() => setModalMallaTodas(false)} disabled={descargando} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                            </div>
                            <form onSubmit={descargarMallaTodas}>
                                <div className="ai-modal-body ai-stack">
                                    <div className="ai-form-grid">
                                        <div className="ai-field">
                                            <label className="ai-label">Desde <em>*</em></label>
                                            <input type="date" required className="ai-input" value={mallaTodas.desde} min={desdeMinimo} onChange={(e) => setMallaTodas({ ...mallaTodas, desde: e.target.value })} />
                                        </div>
                                        <div className="ai-field">
                                            <label className="ai-label">Hasta <em>*</em></label>
                                            <input type="date" required className="ai-input" value={mallaTodas.hasta} min={mallaTodas.desde || desdeMinimo} max={mallaTodas.desde ? sumarDias(mallaTodas.desde, MAX_DIAS_ATRAS - 1) : undefined} onChange={(e) => setMallaTodas({ ...mallaTodas, hasta: e.target.value })} />
                                        </div>
                                    </div>
                                    {errorModal && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{errorModal}</p>}
                                </div>
                                <div className="ai-modal-foot">
                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setModalMallaTodas(false)} disabled={descargando}>Cancelar</button>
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
                        desdeMinimo={desdeMinimo}
                        textos={{
                            subtitulo: `Se aplica a los empleados vigentes del archivo, desde hace ${MAX_DIAS_ATRAS} días, y reemplaza el turno que ya tuvieran esos días. Los días pasados se recalculan (llegada, retraso, ausencias) y en la vista previa ves cómo quedaría cada uno antes de aplicar. Desde esta semana, cada persona debe sumar 42 horas por semana, menos solo en una semana con festivo (ver las reglas abajo).`,
                            paso1: '1. Elige el centro de costo y las fechas, y descarga la plantilla',
                            paso1Detalle: 'Trae la cédula, el nombre, el cargo y el centro de costo de cada persona del listado de abajo, una fila por día. ',
                            equipo: 'Empleados', deEquipo: 'empleados', sinDias: `Ningún empleado vigente tiene días de los últimos ${MAX_DIAS_ATRAS} días en adelante en este archivo.`,
                            pasado: `Más de ${MAX_DIAS_ATRAS} días atrás (no se cargan)`,
                            todosDelEquipo: 'Todas las personas del archivo son empleados vigentes.',
                            omitidos: 'Estas personas están en el archivo pero no se les asigna nada: no están vigentes o no tienen ficha en RRHH.',
                            noACargo: 'Sin contrato vigente',
                            notaPlantillas: 'Los turnos se guardan sin plantilla.'
                        }}
                        onClose={() => setModalMalla(false)}
                        onAplicada={(r) => {
                            setModalMalla(false);
                            setMensaje({ tipo: 'ok', texto: `Malla aplicada: ${r.horarios_aplicados} horarios asignados${r.verificacion ? `, ${r.verificacion.resumen.dias} días pasados recalculados` : ''}` });
                            if (r.verificacion) setVerificacion({ ...r.verificacion, biometrico: r.biometrico || null });
                            cargar();
                        }}
                    />
                )}

                {verificacion && <ModalVerificacion verificacion={verificacion} biometrico={verificacion.biometrico} onClose={() => setVerificacion(null)} />}
            </div>
        </div>
    );
};

export default HorariosWorkforce;
