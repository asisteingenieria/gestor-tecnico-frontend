import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Plus, Pencil, Trash2, ChevronLeft, ChevronRight, X, FileSpreadsheet, Users, LayoutTemplate, CalendarCheck, Moon, CalendarX, CalendarDays, SearchX } from 'lucide-react';
import { asistenciaService } from '../../services/api';
import CargarMallaModal from './CargarMallaModal';
import DescargarMallaEquipoModal from './DescargarMallaEquipoModal';
import { useAuth } from '../../context/AuthContext';
import AlertaSinHorario from './AlertaSinHorario';
import ModalSinHorario from './ModalSinHorario';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import ChipInhabilitado from './ChipInhabilitado';
import FiltroCampaniaEquipo from './FiltroCampaniaEquipo';
import SelectorVistaEquipo from './SelectorVistaEquipo';
import { useAlcanceEquipo, paramsAlcance, TODAS } from '../../hooks/useAlcanceEquipo';
import { autoresDeHorarios, textoSubidoPor, detalleSubidoPor } from '../../utils/subidoPor';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, Leyenda, PanelVista, Pastilla, CargandoVista, TONO } from '../ui';
import {
    novedadDelHorario, textoNovedadAprobada, COLOR_CAMBIO_TURNO, COLOR_INTERCAMBIO, COLOR_LIBRE, COLOR_PENDIENTE, COLOR_HORA_EXTRA,
    colorCambio, etiquetaCambio, tituloCambio, etiquetaHoraExtra, tituloHoraExtra
} from '../../utils/novedadesAsistencia';

// Lo que va debajo del turno (§108): la novedad de asistencia pendiente y las horas extra del día.
const ESTILO_MARCA = { fontSize: 10.5, fontWeight: 600, borderRadius: 4, padding: '1px 4px', lineHeight: 1.3, whiteSpace: 'normal', textAlign: 'center' };
const MarcasDia = ({ pendiente, extras }) => {
    if (!pendiente && extras.length === 0) return null;
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 3 }}>
            {pendiente && (
                <span title={tituloCambio(pendiente)} style={{ ...ESTILO_MARCA, color: COLOR_PENDIENTE, border: `1px dashed ${COLOR_PENDIENTE}` }}>
                    {etiquetaCambio(pendiente)}
                </span>
            )}
            {extras.map((h) => (
                <span key={h.id} title={tituloHoraExtra(h)} style={{
                    ...ESTILO_MARCA, color: COLOR_HORA_EXTRA, border: `1px ${h.estado === 'pendiente' ? 'dashed' : 'solid'} ${COLOR_HORA_EXTRA}`,
                    background: h.estado === 'aprobada' ? `color-mix(in srgb, ${COLOR_HORA_EXTRA} 12%, transparent)` : 'transparent'
                }}>
                    {etiquetaHoraExtra(h)}
                </span>
            ))}
        </div>
    );
};

// Leyenda de las marcas de la grilla (§108).
const LEYENDA_MARCAS = [
    { id: 'm-cambio', fondo: COLOR_CAMBIO_TURNO, label: 'Cambio de turno' },
    { id: 'm-intercambio', fondo: COLOR_INTERCAMBIO, label: '⇄ Intercambio' },
    { id: 'm-libre', fondo: COLOR_LIBRE, label: 'Libre' },
    { id: 'm-pendiente', fondo: COLOR_PENDIENTE, label: 'Pendiente de aprobar' },
    { id: 'm-extra', fondo: COLOR_HORA_EXTRA, label: 'Hora extra' }
];

const DIAS_SEMANA = [
    { valor: 1, label: 'L' }, { valor: 2, label: 'M' }, { valor: 3, label: 'X' },
    { valor: 4, label: 'J' }, { valor: 5, label: 'V' }, { valor: 6, label: 'S' }, { valor: 7, label: 'D' }
];
const DIAS_LABEL_CORTO = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const COLOR_TOKENS = ['hogar', 'tyt', 'tecnologia', 'operacion', 'movil'];

const PLANTILLA_VACIA = {
    nombre: '', hora_entrada: '08:00', hora_salida: '17:00',
    minutos_almuerzo: 60, hora_almuerzo_inicio: '12:30', tolerancia_entrada_min: 0, centro_costo_id: ''
};
const ASIGNACION_VACIA = { empleados: [], desde: '', hasta: '', dias_semana: [1, 2, 3, 4, 5], plantilla_id: '', modalidad: '' };

// Modalidad del día que AsisLock recibe con el horario (asistencia.md §58). Vacío = la del contrato.
const MODALIDADES = [
    { valor: 'presencial', label: 'Presencial' },
    { valor: 'virtual', label: 'Virtual' }
];

// Un jefe tiene gente de varios centros de costo con horarios distintos: se asigna por centro.
// La clave agrupa también a quien no tiene centro de costo en su contrato.
const SIN_CENTRO = 'sin';
function claveCentro(id) { return id == null ? SIN_CENTRO : String(id); }

// Opciones de plantilla para un centro: primero las de ese centro, luego las generales y al final
// las de otros centros (se pueden usar igual, para los casos individuales).
function OpcionesPlantilla({ plantillas, centro }) {
    const opcion = (p, conCentro = false) => (
        <option key={p.idhorario_plantilla} value={p.idhorario_plantilla}>
            {p.nombre}{conCentro && p.centro_costo ? ` (${p.centro_costo})` : ''}{p.dueno ? ` · de ${nombrePropio(p.dueno)}` : ''} · {hhmm(p.hora_entrada)}–{hhmm(p.hora_salida)}
        </option>
    );
    if (!centro || centro === SIN_CENTRO) return plantillas.map((p) => opcion(p, true));
    const delCentro = plantillas.filter((p) => claveCentro(p.centro_costo_id) === centro);
    const generales = plantillas.filter((p) => p.centro_costo_id == null);
    const otras = plantillas.filter((p) => p.centro_costo_id != null && claveCentro(p.centro_costo_id) !== centro);
    return (
        <>
            {delCentro.length > 0 && <optgroup label="De este centro de costo">{delCentro.map((p) => opcion(p))}</optgroup>}
            {generales.length > 0 && <optgroup label="Generales">{generales.map((p) => opcion(p))}</optgroup>}
            {otras.length > 0 && <optgroup label="De otros centros">{otras.map((p) => opcion(p, true))}</optgroup>}
        </>
    );
}

function colorDe(indice) {
    const key = COLOR_TOKENS[indice % COLOR_TOKENS.length];
    return { key, bg: `var(--cat-${key}-soft)`, ink: `var(--cat-${key})` };
}

function hhmm(t) { return t ? t.slice(0, 5) : ''; }

// Clave del turno de una celda: su plantilla o, si se cargó sin plantilla (mallas por Excel), su franja horaria.
function claveTurno(h) {
    return h.horario_plantilla_id ? String(h.horario_plantilla_id) : `h${hhmm(h.hora_entrada)}-${hhmm(h.hora_salida)}`;
}

function lunesDe(fecha) {
    const d = new Date(fecha);
    const dow = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - dow);
    return d;
}
function aIso(d) { return d.toISOString().slice(0, 10); }
// Lunes de una fecha 'AAAA-MM-DD', sin pasar por la zona horaria del navegador.
function lunesIso(iso) {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return aIso(d);
}
function sumarDias(iso, n) {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return aIso(d);
}
function isoDow(iso) {
    const d = new Date(`${iso}T00:00:00Z`);
    return ((d.getUTCDay() + 6) % 7) + 1;
}

// `vistaEquipo` (asistencia.md §146): el coordinador, desde Equipo → Horarios, ve en solo consulta los horarios de las
// mismas personas que en Hoy (su equipo y el resto de su centro de costo). No ve plantillas ni puede asignar ni editar.
const GestionHorarios = ({ vistaEquipo = false }) => {
    // Quien ve todas las campañas (Director de Tecnología, backend asistencia.md §68/§74) entra con su equipo
    // y con el filtro consulta los horarios de otra campaña o de todas, en solo lectura.
    const { verTodas, incluirTodas, campanias, alcance, cambiarAlcance } = useAlcanceEquipo();
    const soloLectura = vistaEquipo || alcance !== '';
    // El coordinador descarga la malla de su equipo y su centro de costo, sin cargarla (§152).
    const { user } = useAuth();
    const [modalDescargaMalla, setModalDescargaMalla] = useState(false);
    const [plantillas, setPlantillas] = useState([]);
    const [equipo, setEquipo] = useState([]);
    const [horariosSemana, setHorariosSemana] = useState([]);
    const [marcas, setMarcas] = useState({ cambios: [], horas_extra: [] });
    const [semanaInicio, setSemanaInicio] = useState(() => aIso(lunesDe(new Date())));
    const [loading, setLoading] = useState(true);
    const [mensaje, setMensaje] = useState(null);
    // Después de cargar una malla: quién del equipo quedó sin horario en sus días (§110). Se queda hasta cerrarla.
    const [cobertura, setCobertura] = useState(null);
    const [busqueda, setBusqueda] = useState('');
    const [centroFiltro, setCentroFiltro] = useState('');
    // Sin horario (§123): filtro de la grilla y, para quien ve todas las campañas, el modal de quién no tiene horario.
    const [soloSinHorario, setSoloSinHorario] = useState(false);
    const [modalSin, setModalSin] = useState(false);
    // Al saltar desde "Sin horario" a otra campaña, el centro y la búsqueda se aplican cuando cambia el alcance.
    const pendienteSin = useRef(null);

    const [modalPlantilla, setModalPlantilla] = useState(null); // null | 'nueva' | plantilla obj
    const [formPlantilla, setFormPlantilla] = useState(PLANTILLA_VACIA);
    const [guardandoPlantilla, setGuardandoPlantilla] = useState(false);

    const [modalMalla, setModalMalla] = useState(false);
    const [modalAsignar, setModalAsignar] = useState(false);
    const [formAsignacion, setFormAsignacion] = useState(ASIGNACION_VACIA);
    const [buscarEmpleado, setBuscarEmpleado] = useState('');
    const [centroAsignar, setCentroAsignar] = useState('');
    const [asignando, setAsignando] = useState(false);

    const [celda, setCelda] = useState(null); // { empleado, fecha, existente }
    const [celdaPlantillaId, setCeldaPlantillaId] = useState('');
    const [celdaModalidad, setCeldaModalidad] = useState('');
    const [guardandoCelda, setGuardandoCelda] = useState(false);

    const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => sumarDias(semanaInicio, i)), [semanaInicio]);

    const cargarSemana = async (inicio) => {
        const params = { desde: inicio, hasta: sumarDias(inicio, 6), ...(vistaEquipo ? {} : paramsAlcance(alcance)) };
        const [{ data }, rMarcas] = await Promise.all([
            vistaEquipo ? asistenciaService.getHorariosVistaEquipo(params) : asistenciaService.getHorarios(params),
            // Si las marcas fallan, la grilla se ve igual sin ellas.
            (vistaEquipo ? asistenciaService.getMarcasHorariosVistaEquipo(params) : asistenciaService.getMarcasHorarios(params))
                .catch(() => ({ data: { cambios: [], horas_extra: [] } }))
        ]);
        setHorariosSemana(data);
        setMarcas(rMarcas.data);
    };

    const cargarTodo = async () => {
        setLoading(true);
        try {
            const [rPlantillas, rEquipo] = await Promise.all([
                // El coordinador no tiene plantillas (son de quien gestiona).
                vistaEquipo ? Promise.resolve({ data: [] }) : asistenciaService.getPlantillas(),
                asistenciaService.getEquipo(vistaEquipo ? {} : paramsAlcance(alcance))
            ]);
            setPlantillas(rPlantillas.data);
            // /equipo trae todo el árbol del director (§51); horarios solo asigna a quien gestiona:
            // su gente y, el director, también la de sus jefes (`gestiona`, §178). El coordinador
            // ve a todos los de su vista de Equipo.
            setEquipo(vistaEquipo ? rEquipo.data : rEquipo.data.filter((e) => (e.gestiona ?? e.directo) !== false));
            await cargarSemana(semanaInicio);
        } catch (err) {
            setMensaje({ tipo: 'error', texto: err.response?.data?.message || 'No se pudo cargar la información' });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        setCentroFiltro(pendienteSin.current?.centro ?? '');
        if (pendienteSin.current) setBusqueda(pendienteSin.current.busqueda);
        pendienteSin.current = null;
        cargarTodo();
    }, [alcance]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { if (!loading) cargarSemana(semanaInicio); }, [semanaInicio]); // eslint-disable-line react-hooks/exhaustive-deps

    const conteoPorPlantilla = useMemo(() => {
        const mapa = {};
        horariosSemana.forEach((h) => {
            if (h.es_descanso) return;
            const clave = claveTurno(h);
            mapa[clave] = mapa[clave] || new Set();
            mapa[clave].add(h.users_company_id);
        });
        return mapa;
    }, [horariosSemana]);

    const plantillasVista = useMemo(() => {
        if (!soloLectura) return plantillas.map((p) => ({ ...p, clave: String(p.idhorario_plantilla) }));
        // En otra campaña: los turnos que usa esa gente en la semana, por plantilla o, sin ella, por franja horaria.
        const mapa = new Map();
        horariosSemana.forEach((h) => {
            const clave = claveTurno(h);
            if (h.es_descanso || mapa.has(clave)) return;
            mapa.set(clave, {
                clave, idhorario_plantilla: h.horario_plantilla_id || clave,
                nombre: h.plantilla || `Turno ${hhmm(h.hora_entrada)}–${hhmm(h.hora_salida)}`,
                hora_entrada: h.hora_entrada, hora_salida: h.hora_salida, minutos_almuerzo: h.minutos_almuerzo,
                hora_almuerzo_inicio: h.hora_almuerzo_inicio, tolerancia_entrada_min: h.tolerancia_entrada_min, centro_costo_id: null
            });
        });
        return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
    }, [soloLectura, plantillas, horariosSemana]);

    const mapaCeldas = useMemo(() => {
        const mapa = {};
        horariosSemana.forEach((h) => { mapa[`${h.users_company_id}_${h.fecha.slice(0, 10)}`] = h; });
        return mapa;
    }, [horariosSemana]);

    // Marcas por celda (§108): `${users_company_id}_${fecha}` → cambios y horas extra.
    const marcasPorCelda = useMemo(() => {
        const cambios = {};
        const extras = {};
        (marcas.cambios ?? []).forEach((c) => { (cambios[`${c.users_company_id}_${c.fecha}`] ??= []).push(c); });
        (marcas.horas_extra ?? []).forEach((h) => { (extras[`${h.users_company_id}_${h.fecha}`] ??= []).push(h); });
        return { cambios, extras };
    }, [marcas]);

    // Días en una novedad de RRHH (vacaciones, incapacidad…): no les falta horario (backend asistencia.md §161).
    const novedadDe = useMemo(() => {
        const porPersona = new Map();
        for (const n of marcas.novedades ?? []) {
            if (!porPersona.has(n.users_company_id)) porPersona.set(n.users_company_id, []);
            porPersona.get(n.users_company_id).push(n);
        }
        return (id, fecha) => (porPersona.get(Number(id)) ?? []).find((n) => fecha >= n.fecha_inicial && fecha <= n.fecha_final) ?? null;
    }, [marcas]);
    const faltaHorario = (id, fecha) => !mapaCeldas[`${id}_${fecha}`] && !novedadDe(id, fecha);

    // Centros de costo del equipo con su conteo, ordenados por nombre (sin centro al final).
    const centros = useMemo(() => {
        const mapa = new Map();
        equipo.forEach((e) => {
            const clave = claveCentro(e.centro_costo_id);
            const actual = mapa.get(clave) || { clave, nombre: e.centro_costo || 'Sin centro de costo', campania: e.campania, total: 0 };
            actual.total += 1;
            mapa.set(clave, actual);
        });
        return [...mapa.values()].sort((a, b) => (a.clave === SIN_CENTRO) - (b.clave === SIN_CENTRO) || a.nombre.localeCompare(b.nombre));
    }, [equipo]);
    const nombreCentro = (clave) => centros.find((c) => c.clave === clave)?.nombre || '';

    // Agrupa una lista del equipo por centro de costo, en el orden de `centros`.
    const agruparPorCentro = (lista) => centros
        .map((c) => ({ ...c, empleados: lista.filter((e) => claveCentro(e.centro_costo_id) === c.clave) }))
        .filter((g) => g.empleados.length > 0);

    const q = busqueda.trim().toLowerCase();
    const gruposSemana = agruparPorCentro(equipo.filter((e) => (!centroFiltro || claveCentro(e.centro_costo_id) === centroFiltro)
        && (!q || (e.nombre || '').toLowerCase().includes(q) || String(e.cedula || '').includes(q))
        && (!soloSinHorario || dias.some((fecha) => faltaHorario(e.users_company_id, fecha)))));

    // "Ver" desde el modal de Sin horario (§123): la campaña, el centro y la persona, en la semana del "desde", con el
    // filtro "Solo personas sin horario" prendido.
    const verSinHorario = ({ idcampania, centro, persona, desde }) => {
        if (idcampania == null) return;
        const id = String(idcampania);
        const clave = centro === '' ? '' : claveCentro(centro);
        const busquedaPersona = persona ? String(persona.numero_identificacion || '') : '';
        setSemanaInicio(lunesIso(desde));
        setSoloSinHorario(true);
        setModalSin(false);
        if (id === alcance) {
            setCentroFiltro(clave);
            setBusqueda(busquedaPersona);
        } else {
            pendienteSin.current = { centro: clave, busqueda: busquedaPersona };
            cambiarAlcance(id);
        }
    };

    // Con un centro filtrado, el panel muestra las plantillas de ese centro y las generales.
    const plantillasVisibles = centroFiltro && !soloLectura
        ? plantillasVista.filter((p) => p.centro_costo_id == null || claveCentro(p.centro_costo_id) === centroFiltro)
        : plantillasVista;
    const nombreAlcance = alcance === TODAS
        ? 'todas las campañas'
        : primeraMayuscula(campanias.find((c) => String(c.idcampania) === alcance)?.nombre || 'campaña');

    // --- Plantillas ---
    const abrirNuevaPlantilla = () => {
        // Con un centro filtrado, la plantilla nueva nace para ese centro.
        setFormPlantilla({ ...PLANTILLA_VACIA, centro_costo_id: centroFiltro && centroFiltro !== SIN_CENTRO ? centroFiltro : '' });
        setModalPlantilla('nueva');
    };
    const abrirEditarPlantilla = (p) => {
        setFormPlantilla({
            nombre: p.nombre, hora_entrada: hhmm(p.hora_entrada), hora_salida: hhmm(p.hora_salida),
            minutos_almuerzo: p.minutos_almuerzo, hora_almuerzo_inicio: hhmm(p.hora_almuerzo_inicio),
            tolerancia_entrada_min: p.tolerancia_entrada_min,
            centro_costo_id: p.centro_costo_id != null ? String(p.centro_costo_id) : ''
        });
        setModalPlantilla(p);
    };

    const guardarPlantilla = async (e) => {
        e.preventDefault();
        setGuardandoPlantilla(true);
        setMensaje(null);
        const payload = {
            nombre: formPlantilla.nombre,
            hora_entrada: `${formPlantilla.hora_entrada}:00`,
            hora_salida: `${formPlantilla.hora_salida}:00`,
            hora_almuerzo_inicio: formPlantilla.hora_almuerzo_inicio ? `${formPlantilla.hora_almuerzo_inicio}:00` : null,
            minutos_almuerzo: Number(formPlantilla.minutos_almuerzo),
            tolerancia_entrada_min: Number(formPlantilla.tolerancia_entrada_min),
            centro_costo_id: formPlantilla.centro_costo_id ? Number(formPlantilla.centro_costo_id) : null
        };
        try {
            if (modalPlantilla === 'nueva') {
                await asistenciaService.crearPlantilla(payload);
                setMensaje({ tipo: 'ok', texto: 'Plantilla creada.' });
            } else {
                await asistenciaService.actualizarPlantilla(modalPlantilla.idhorario_plantilla, payload);
                setMensaje({ tipo: 'ok', texto: 'Plantilla actualizada.' });
            }
            setModalPlantilla(null);
            cargarTodo();
        } catch (err) {
            setMensaje({ tipo: 'error', texto: err.response?.data?.message || 'No se pudo guardar la plantilla' });
        } finally {
            setGuardandoPlantilla(false);
        }
    };

    const eliminarPlantilla = async (id) => {
        try {
            await asistenciaService.eliminarPlantilla(id);
            cargarTodo();
        } catch (err) {
            setMensaje({ tipo: 'error', texto: err.response?.data?.message || 'No se pudo eliminar la plantilla' });
        }
    };

    // --- Asignación masiva ---
    const toggleEmpleado = (id) => {
        setFormAsignacion((prev) => ({
            ...prev,
            empleados: prev.empleados.includes(id) ? prev.empleados.filter((e) => e !== id) : [...prev.empleados, id]
        }));
    };
    // "Seleccionar todos" actúa sobre lo que muestra el buscador: sin búsqueda, todo el equipo.
    const toggleTodos = (visibles) => {
        const ids = visibles.map((emp) => emp.users_company_id);
        setFormAsignacion((prev) => {
            const todosMarcados = ids.length > 0 && ids.every((id) => prev.empleados.includes(id));
            return {
                ...prev,
                empleados: todosMarcados
                    ? prev.empleados.filter((id) => !ids.includes(id))
                    : [...new Set([...prev.empleados, ...ids])]
            };
        });
    };
    const toggleDia = (dia) => {
        setFormAsignacion((prev) => ({
            ...prev,
            dias_semana: prev.dias_semana.includes(dia) ? prev.dias_semana.filter((d) => d !== dia) : [...prev.dias_semana, dia]
        }));
    };

    const textoBusqueda = buscarEmpleado.trim().toLowerCase();
    const empleadosVisibles = equipo.filter((e) => (!centroAsignar || claveCentro(e.centro_costo_id) === centroAsignar)
        && (!textoBusqueda || (e.nombre || '').toLowerCase().includes(textoBusqueda)));
    const gruposAsignar = agruparPorCentro(empleadosVisibles);

    const abrirAsignar = () => {
        setFormAsignacion(ASIGNACION_VACIA);
        setBuscarEmpleado('');
        setCentroAsignar(centroFiltro);
        setModalAsignar(true);
    };
    // Al cambiar de centro se limpia la selección: se asigna un centro, con su plantilla, a la vez.
    const cambiarCentroAsignar = (clave) => {
        setCentroAsignar(clave);
        setFormAsignacion((prev) => ({ ...prev, empleados: [], plantilla_id: '' }));
    };

    const asignar = async (e) => {
        e.preventDefault();
        setAsignando(true);
        setMensaje(null);
        try {
            const { data } = await asistenciaService.asignarHorarios({
                empleados: formAsignacion.empleados,
                desde: formAsignacion.desde,
                hasta: formAsignacion.hasta,
                dias_semana: formAsignacion.dias_semana,
                plantilla_id: Number(formAsignacion.plantilla_id),
                // Sin modalidad, cada día conserva la que ya tenía.
                modalidad: formAsignacion.modalidad || undefined
            });
            setMensaje({ tipo: 'ok', texto: `${data.horarios_creados ?? ''} horario(s) asignado(s).` });
            setFormAsignacion(ASIGNACION_VACIA);
            setModalAsignar(false);
            cargarSemana(semanaInicio);
        } catch (err) {
            setMensaje({ tipo: 'error', texto: err.response?.data?.message || 'No se pudo asignar el horario' });
        } finally {
            setAsignando(false);
        }
    };

    // --- Celda individual ---
    const abrirCelda = (empleado, fecha) => {
        if (soloLectura) return;
        const existente = mapaCeldas[`${empleado.users_company_id}_${fecha}`] || null;
        setCelda({ empleado, fecha, existente });
        setCeldaPlantillaId(existente?.horario_plantilla_id ? String(existente.horario_plantilla_id) : '');
        setCeldaModalidad(existente?.modalidad || '');
    };

    const guardarCelda = async () => {
        if (!celda || (!celdaPlantillaId && !celda.existente)) return;
        setGuardandoCelda(true);
        try {
            const existente = celda.existente;
            const cambioPlantilla = celdaPlantillaId && String(existente?.horario_plantilla_id ?? '') !== celdaPlantillaId;
            if (cambioPlantilla || !existente) {
                await asistenciaService.asignarHorarios({
                    empleados: [celda.empleado.users_company_id],
                    desde: celda.fecha,
                    hasta: celda.fecha,
                    dias_semana: [isoDow(celda.fecha)],
                    plantilla_id: Number(celdaPlantillaId),
                    modalidad: celdaModalidad || undefined
                });
            }
            // Asignar no borra la modalidad (la conserva si no viene): volver a "la del contrato" va por PUT.
            if (existente && (existente.modalidad || '') !== celdaModalidad && (!cambioPlantilla || !celdaModalidad)) {
                await asistenciaService.actualizarHorario(existente.idhorario_asignado, { modalidad: celdaModalidad || null });
            }
            setCelda(null);
            cargarSemana(semanaInicio);
        } catch (err) {
            setMensaje({ tipo: 'error', texto: err.response?.data?.message || 'No se pudo asignar el turno' });
        } finally {
            setGuardandoCelda(false);
        }
    };

    const marcarDescanso = async () => {
        if (!celda?.existente) return;
        setGuardandoCelda(true);
        try {
            await asistenciaService.actualizarHorario(celda.existente.idhorario_asignado, { es_descanso: true });
            setCelda(null);
            cargarSemana(semanaInicio);
        } catch (err) {
            setMensaje({ tipo: 'error', texto: err.response?.data?.message || 'No se pudo marcar el descanso' });
        } finally {
            setGuardandoCelda(false);
        }
    };

    const eliminarCelda = async () => {
        if (!celda?.existente) return;
        setGuardandoCelda(true);
        try {
            await asistenciaService.eliminarHorario(celda.existente.idhorario_asignado);
            setCelda(null);
            cargarSemana(semanaInicio);
        } catch (err) {
            setMensaje({ tipo: 'error', texto: err.response?.data?.message || 'No se pudo eliminar el turno' });
        } finally {
            setGuardandoCelda(false);
        }
    };

    if (loading) {
        return <div className="ai-content"><CargandoVista /></div>;
    }

    // Totales de la semana visible (con los filtros de centro y búsqueda): turnos, descansos y celdas sin horario.
    const personasSemana = gruposSemana.flatMap((g) => g.empleados);
    const celdasSemana = personasSemana.flatMap((emp) => dias.map((fecha) => mapaCeldas[`${emp.users_company_id}_${fecha}`]));
    const totalSemana = {
        personas: gruposSemana.reduce((a, g) => a + g.empleados.length, 0),
        turnos: celdasSemana.filter((h) => h && !h.es_descanso).length,
        descansos: celdasSemana.filter((h) => h?.es_descanso).length,
        sinHorario: personasSemana.reduce((a, emp) => a + dias.filter((fecha) => faltaHorario(emp.users_company_id, fecha)).length, 0)
    };

    return (
        <div className="ai-content">
            <EncabezadoVista
                icono={CalendarClock}
                titulo={soloLectura ? 'Horarios' : 'Horarios del equipo'}
                subtitulo={vistaEquipo ? `Tu equipo y tu centro de costo · ${equipo.length} persona${equipo.length === 1 ? '' : 's'} · solo consulta` : soloLectura ? `${primeraMayuscula(nombreAlcance)} · ${equipo.length} persona${equipo.length === 1 ? '' : 's'} · solo consulta` : 'Plantillas de turno y asignación semanal'}
            >
                {vistaEquipo && <SelectorVistaEquipo />}
                {vistaEquipo && (
                    <button type="button" className="ai-monitor-btn" onClick={() => setModalDescargaMalla(true)}
                        title="Plantilla de horarios de tu equipo y tu centro de costo, o de un coordinador; fechas pasadas o futuras">
                        <FileSpreadsheet size={15} strokeWidth={2} /> Descargar malla
                    </button>
                )}
                {verTodas && !vistaEquipo && <FiltroCampaniaEquipo alcance={alcance} campanias={campanias} onChange={cambiarAlcance} incluirTodas={incluirTodas} />}
                {incluirTodas && !vistaEquipo && (
                    <button type="button" className="ai-monitor-btn" onClick={() => setModalSin(true)}>
                        <SearchX size={15} strokeWidth={2} /> Sin horario
                    </button>
                )}
                {!soloLectura && (<>
                    <button type="button" className="ai-monitor-btn" onClick={abrirNuevaPlantilla}>
                        <Plus size={15} strokeWidth={2} /> Nueva plantilla
                    </button>
                    <button type="button" className="ai-monitor-btn" onClick={() => setModalMalla(true)}>
                        <FileSpreadsheet size={15} strokeWidth={2} /> Cargar malla (Excel)
                    </button>
                    <button type="button" className="ai-monitor-btn ai-monitor-btn--primario" onClick={abrirAsignar}>
                        <CalendarClock size={15} strokeWidth={2} /> Asignar horario
                    </button>
                </>)}
            </EncabezadoVista>

            {modalDescargaMalla && (
                <DescargarMallaEquipoModal equipo={equipo} miId={user?.users_company_id} onClose={() => setModalDescargaMalla(false)} />
            )}

            {modalMalla && (
                <CargarMallaModal
                    centros={centros.filter((c) => c.clave !== SIN_CENTRO).map((c) => ({ id: c.clave, nombre: c.nombre }))}
                    centroInicial={centroFiltro}
                    onClose={() => setModalMalla(false)}
                    onAplicada={async (resultado) => {
                        setModalMalla(false);
                        setCobertura(resultado.cobertura ?? null);
                        const creadas = resultado.plantillas_creadas?.length ?? 0;
                        setMensaje({
                            tipo: 'ok',
                            texto: `Malla aplicada: ${resultado.horarios_aplicados} horarios asignados${creadas ? ` y ${creadas} plantillas nuevas` : ''}`
                        });
                        const [rPlantillas] = await Promise.all([asistenciaService.getPlantillas(), cargarSemana(semanaInicio)]);
                        setPlantillas(rPlantillas.data);
                    }}
                />
            )}

            {mensaje && (
                <p style={{ color: mensaje.tipo === 'ok' ? 'var(--success)' : 'var(--danger)', fontSize: 13 }}>{mensaje.texto}</p>
            )}

            <AlertaSinHorario cobertura={cobertura} onCerrar={() => setCobertura(null)} />

            <Mosaicos>
                <Mosaico color={TONO.info} icono={Users} valor={totalSemana.personas} label="Personas" />
                <Mosaico color={TONO.acento} icono={LayoutTemplate} valor={plantillasVisibles.length} label={soloLectura ? 'Turnos distintos' : 'Plantillas'} />
                <Mosaico color={TONO.exito} icono={CalendarCheck} valor={totalSemana.turnos} label="Turnos esta semana" />
                <Mosaico color="descanso" icono={Moon} valor={totalSemana.descansos} label="Descansos" />
                <Mosaico color={totalSemana.sinHorario > 0 ? 'no_llego' : TONO.suave} icono={CalendarX} valor={totalSemana.sinHorario} label="Días sin horario" />
            </Mosaicos>

            <BarraFiltros>
                <div className="ai-datenav">
                    <button type="button" className="ai-icon-btn" onClick={() => setSemanaInicio((s) => sumarDias(s, -7))} aria-label="Semana anterior"><ChevronLeft size={16} strokeWidth={1.75} /></button>
                    <b>{DIAS_LABEL_CORTO[0]} {dias[0].slice(8, 10)} – {DIAS_LABEL_CORTO[6]} {dias[6].slice(8, 10)} {dias[6].slice(0, 4)}</b>
                    <button type="button" className="ai-icon-btn" onClick={() => setSemanaInicio((s) => sumarDias(s, 7))} aria-label="Semana siguiente"><ChevronRight size={16} strokeWidth={1.75} /></button>
                </div>
                <CampoBusqueda value={busqueda} onChange={setBusqueda} placeholder="Buscar empleado..." />
                <select className="ai-input ai-monitor-select" value={centroFiltro} onChange={(e) => setCentroFiltro(e.target.value)} aria-label="Centro de costo">
                    <option value="">Todos los centros de costo ({equipo.length})</option>
                    {centros.map((c) => <option key={c.clave} value={c.clave}>{c.nombre} ({c.total})</option>)}
                </select>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    <input type="checkbox" checked={soloSinHorario} onChange={(e) => setSoloSinHorario(e.target.checked)} />
                    Solo personas sin horario
                </label>
            </BarraFiltros>

            {modalSin && (
                <ModalSinHorario
                    consultar={asistenciaService.getSinHorarioTodas}
                    desdeInicial={dias[0]}
                    hastaInicial={dias[6]}
                    onVer={verSinHorario}
                    onClose={() => setModalSin(false)}
                />
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '340px minmax(0, 1fr)', gap: 'var(--space-5)', alignItems: 'start' }}>
                <PanelVista
                    icono={LayoutTemplate}
                    titulo={soloLectura ? 'Turnos de la semana' : 'Plantillas de turno'}
                    extra={centroFiltro ? <span style={{ fontSize: 12, color: 'var(--mon-head-ink)', opacity: 0.85 }}>{nombreCentro(centroFiltro)} y generales</span> : null}
                >
                    <div className="ai-panel-body">
                        {plantillasVisibles.map((p) => {
                            const c = colorDe(plantillasVista.indexOf(p));
                            const entradaMin = Number(hhmm(p.hora_entrada).split(':')[0]) * 60 + Number(hhmm(p.hora_entrada).split(':')[1]);
                            const salidaMin = Number(hhmm(p.hora_salida).split(':')[0]) * 60 + Number(hhmm(p.hora_salida).split(':')[1]);
                            const cruza = salidaMin <= entradaMin;
                            const anchoMin = cruza ? 1440 - entradaMin : salidaMin - entradaMin;
                            const personas = conteoPorPlantilla[p.clave]?.size || 0;
                            return (
                                <div key={p.idhorario_plantilla} className="ai-shift">
                                    <div className="ai-shift-row">
                                        <span className="ai-swatch" style={{ background: c.ink }} />
                                        <span style={{ fontWeight: 600, fontSize: 14 }}>{p.nombre}</span>
                                        {!soloLectura && (
                                        <span className="ai-row ai-row-actions" style={{ gap: 2 }}>
                                            <button type="button" className="ai-icon-btn" onClick={() => abrirEditarPlantilla(p)} aria-label="Editar"><Pencil size={14} strokeWidth={1.75} /></button>
                                            <button type="button" className="ai-icon-btn ai-icon-btn--danger" onClick={() => eliminarPlantilla(p.idhorario_plantilla)} aria-label="Eliminar"><Trash2 size={14} strokeWidth={1.75} /></button>
                                        </span>
                                        )}
                                    </div>
                                    {!soloLectura && <span style={{ alignSelf: 'flex-start' }}><Pastilla color={p.centro_costo ? TONO.info : TONO.suave}>{p.centro_costo || 'General'}</Pastilla></span>}
                                    {/* Plantilla de uno de sus jefes, que el director también usa (§178). */}
                                    {!soloLectura && p.dueno && <span className="ai-muted" style={{ fontSize: 12 }}>De {nombrePropio(p.dueno)}</span>}
                                    <span className="ai-muted" style={{ fontSize: 13 }}>{hhmm(p.hora_entrada)} – {hhmm(p.hora_salida)}{cruza ? ' (cruza medianoche)' : ''}</span>
                                    <div className="ai-shift-bar">
                                        <span style={{ left: `${(entradaMin / 1440) * 100}%`, width: `${(anchoMin / 1440) * 100}%`, background: c.ink }} />
                                    </div>
                                    <span className="ai-muted" style={{ fontSize: 12 }}>
                                        Almuerzo {p.minutos_almuerzo} min{p.hora_almuerzo_inicio ? ` a las ${hhmm(p.hora_almuerzo_inicio)}` : ''} · Tolerancia {p.tolerancia_entrada_min} min · {personas} persona{personas === 1 ? '' : 's'} esta semana
                                    </span>
                                </div>
                            );
                        })}
                        {plantillasVisibles.length === 0 && (
                            <div className="ai-empty">
                                <CalendarClock size={36} strokeWidth={1.5} style={{ color: 'var(--ink-subtle)' }} />
                                <p>{soloLectura ? 'Sin turnos asignados esta semana.' : centroFiltro ? 'Sin plantillas para este centro de costo.' : 'Sin plantillas todavía.'}</p>
                            </div>
                        )}
                    </div>
                </PanelVista>

                <PanelVista
                    icono={CalendarDays}
                    titulo="Semana"
                    extra={
                        <Leyenda enPanel ariaLabel="Colores de las plantillas y de las novedades"
                            items={[...plantillasVista.slice(0, 5).map((p, i) => ({ id: p.idhorario_plantilla, fondo: colorDe(i).ink, label: p.nombre })), ...LEYENDA_MARCAS]} />
                    }
                >
                    <div className="ai-panel-body" style={{ overflowX: 'auto', paddingTop: 0 }}>
                        <table className="ai-week">
                            <thead>
                                <tr>
                                    <th>Empleado</th>
                                    {dias.map((fecha, i) => (
                                        <th key={fecha}>{DIAS_LABEL_CORTO[i]}<small>{fecha.slice(8, 10)}/{fecha.slice(5, 7)}</small></th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {gruposSemana.map((grupo) => (
                                    <React.Fragment key={grupo.clave}>
                                    <tr>
                                        <td colSpan={8} className="ai-monitor-grupo">
                                            {grupo.nombre}{grupo.campania ? ` · ${grupo.campania}` : ''}
                                            <span className="ai-monitor-grupo-n"> · {grupo.empleados.length} persona{grupo.empleados.length === 1 ? '' : 's'}</span>
                                        </td>
                                    </tr>
                                    {grupo.empleados.map((emp) => {
                                    // Quién subió los horarios de esta persona en la semana (§157).
                                    const autores = autoresDeHorarios(dias.map((f) => mapaCeldas[`${emp.users_company_id}_${f}`]));
                                    return (
                                    <tr key={emp.users_company_id}>
                                        <td style={{ fontWeight: 600 }}>
                                            {nombrePropio(emp.nombre)}
                                            <ChipInhabilitado id={emp.users_company_id} />
                                            {autores.length > 0 && (
                                                <div className="ai-muted" style={{ fontSize: 11, fontWeight: 400 }} title={detalleSubidoPor(autores)}>
                                                    {textoSubidoPor(autores)}
                                                </div>
                                            )}
                                        </td>
                                        {dias.map((fecha) => {
                                            const clave = `${emp.users_company_id}_${fecha}`;
                                            const h = mapaCeldas[clave];
                                            const esHoy = fecha === aIso(new Date());
                                            // Novedades de asistencia y horas extra del día (§108).
                                            const cambiosDia = marcasPorCelda.cambios[clave] ?? [];
                                            const extrasDia = marcasPorCelda.extras[clave] ?? [];
                                            const marcaAprobada = cambiosDia.find((c) => c.estado === 'aprobada');
                                            const debajo = <MarcasDia pendiente={cambiosDia.find((c) => c.estado === 'pendiente')} extras={extrasDia} />;
                                            if (!h) {
                                                const novedad = novedadDe(emp.users_company_id, fecha);
                                                return (
                                                    <td key={fecha} className={esHoy ? 'is-today' : ''}>
                                                        <button type="button" className="ai-sh ai-sh--off" style={{ cursor: soloLectura ? 'default' : 'pointer', width: '100%' }} onClick={() => abrirCelda(emp, fecha)}
                                                            title={novedad ? `${novedad.tipo} (novedad de RRHH): no necesita horario` : undefined}>
                                                            {novedad ? <span style={{ fontSize: 11 }}>{novedad.tipo}</span> : '—'}
                                                        </button>
                                                        {debajo}
                                                    </td>
                                                );
                                            }
                                            // Turno o libre que dejó una novedad de asistencia aprobada (§103.2).
                                            const aprobada = novedadDelHorario(h.notas);
                                            if (h.es_descanso) {
                                                const libre = aprobada?.tipo === 'libre' || h.es_libre;
                                                return (
                                                    <td key={fecha} className={esHoy ? 'is-today' : ''}>
                                                        <button type="button" className="ai-sh ai-sh--off"
                                                            title={marcaAprobada ? tituloCambio(marcaAprobada) : aprobada ? textoNovedadAprobada(aprobada) : undefined}
                                                            style={{ cursor: soloLectura ? 'default' : 'pointer', width: '100%', ...(libre ? { background: '#ede9fe', color: '#5b21b6' } : {}), ...(marcaAprobada && !libre ? { boxShadow: `inset 0 0 0 2px ${colorCambio(marcaAprobada)}` } : {}) }} onClick={() => abrirCelda(emp, fecha)}>
                                                            {libre ? 'Libre' : 'Descanso'}
                                                            {marcaAprobada
                                                                ? <small style={{ color: libre ? undefined : colorCambio(marcaAprobada), fontWeight: 700 }}>{etiquetaCambio(marcaAprobada)}</small>
                                                                : aprobada && <small>Aprobado #{aprobada.id}</small>}
                                                        </button>
                                                        {debajo}
                                                    </td>
                                                );
                                            }
                                            const idx = plantillasVista.findIndex((p) => p.clave === claveTurno(h));
                                            const c = colorDe(idx >= 0 ? idx : 0);
                                            // Sin plantilla, la franja ya va debajo: la celda dice solo "Turno".
                                            const nombrePlantilla = h.horario_plantilla_id ? (plantillasVista[idx]?.nombre || h.plantilla || 'Turno') : 'Turno';
                                            return (
                                                <td key={fecha} className={esHoy ? 'is-today' : ''}>
                                                    <button
                                                        type="button" className="ai-sh"
                                                        title={marcaAprobada ? tituloCambio(marcaAprobada) : aprobada ? textoNovedadAprobada({ ...aprobada, hora_entrada: hhmm(h.hora_entrada), hora_salida: hhmm(h.hora_salida) }) : undefined}
                                                        style={{ cursor: soloLectura ? 'default' : 'pointer', width: '100%', background: c.bg, color: c.ink, border: 0, ...(marcaAprobada || aprobada ? { boxShadow: `inset 0 0 0 2px ${colorCambio(marcaAprobada) ?? COLOR_CAMBIO_TURNO}` } : {}) }}
                                                        onClick={() => abrirCelda(emp, fecha)}
                                                    >
                                                        {nombrePlantilla}
                                                        <small>{hhmm(h.hora_entrada)}–{hhmm(h.hora_salida)}{h.modalidad === 'virtual' ? ' · Virtual' : ''}</small>
                                                        {marcaAprobada
                                                            ? <small style={{ color: colorCambio(marcaAprobada), fontWeight: 700 }}>{etiquetaCambio(marcaAprobada)}</small>
                                                            : aprobada && <small style={{ color: COLOR_CAMBIO_TURNO, fontWeight: 700 }}>Cambio aprobado #{aprobada.id}</small>}
                                                    </button>
                                                    {debajo}
                                                </td>
                                            );
                                        })}
                                    </tr>
                                    );
                                    })}
                                    </React.Fragment>
                                ))}
                                {gruposSemana.length === 0 && (
                                    <tr><td colSpan={8} className="ai-muted" style={{ textAlign: 'center', padding: 20 }}>Nadie coincide con la búsqueda.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </PanelVista>
            </div>

            {modalPlantilla && (
                <div className="ai-overlay" onClick={() => setModalPlantilla(null)}>
                    <div className="ai-modal ai-modal--sm" onClick={(e) => e.stopPropagation()}>
                        <div className="ai-modal-head">
                            <span className="ai-modal-icon"><CalendarClock size={20} strokeWidth={1.75} /></span>
                            <div><h3 className="ai-modal-title">{modalPlantilla === 'nueva' ? 'Nueva plantilla' : 'Editar plantilla'}</h3></div>
                            <button type="button" className="ai-icon-btn" onClick={() => setModalPlantilla(null)} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                        </div>
                        <form onSubmit={guardarPlantilla}>
                            <div className="ai-modal-body ai-form-grid">
                                <div className="ai-field span-2">
                                    <label className="ai-label">Nombre <em>*</em></label>
                                    <input required className="ai-input" value={formPlantilla.nombre} onChange={(e) => setFormPlantilla({ ...formPlantilla, nombre: e.target.value })} />
                                </div>
                                <div className="ai-field span-2">
                                    <label className="ai-label">Centro de costo</label>
                                    <select className="ai-input" value={formPlantilla.centro_costo_id} onChange={(e) => setFormPlantilla({ ...formPlantilla, centro_costo_id: e.target.value })}>
                                        <option value="">General (cualquier centro de costo)</option>
                                        {centros.filter((c) => c.clave !== SIN_CENTRO).map((c) => <option key={c.clave} value={c.clave}>{c.nombre}</option>)}
                                        {/* Un centro que ya no está en el equipo sigue visible al editar. */}
                                        {modalPlantilla !== 'nueva' && modalPlantilla.centro_costo_id != null && !centros.some((c) => c.clave === String(modalPlantilla.centro_costo_id)) && (
                                            <option value={String(modalPlantilla.centro_costo_id)}>{modalPlantilla.centro_costo}</option>
                                        )}
                                    </select>
                                </div>
                                <div className="ai-field">
                                    <label className="ai-label">Entrada <em>*</em></label>
                                    <input type="time" required className="ai-input" value={formPlantilla.hora_entrada} onChange={(e) => setFormPlantilla({ ...formPlantilla, hora_entrada: e.target.value })} />
                                </div>
                                <div className="ai-field">
                                    <label className="ai-label">Salida <em>*</em></label>
                                    <input type="time" required className="ai-input" value={formPlantilla.hora_salida} onChange={(e) => setFormPlantilla({ ...formPlantilla, hora_salida: e.target.value })} />
                                </div>
                                <div className="ai-field">
                                    <label className="ai-label">Almuerzo (min)</label>
                                    <input type="number" min="0" className="ai-input" value={formPlantilla.minutos_almuerzo} onChange={(e) => setFormPlantilla({ ...formPlantilla, minutos_almuerzo: e.target.value })} />
                                </div>
                                <div className="ai-field">
                                    <label className="ai-label">Hora almuerzo</label>
                                    <input type="time" className="ai-input" value={formPlantilla.hora_almuerzo_inicio} onChange={(e) => setFormPlantilla({ ...formPlantilla, hora_almuerzo_inicio: e.target.value })} />
                                </div>
                                <div className="ai-field">
                                    <label className="ai-label">Tolerancia (min)</label>
                                    <input type="number" min="0" className="ai-input" value={formPlantilla.tolerancia_entrada_min} onChange={(e) => setFormPlantilla({ ...formPlantilla, tolerancia_entrada_min: e.target.value })} />
                                </div>
                            </div>
                            <div className="ai-modal-foot">
                                <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setModalPlantilla(null)}>Cancelar</button>
                                <button type="submit" className="ai-btn ai-btn--primary" disabled={guardandoPlantilla}>{guardandoPlantilla ? 'Guardando...' : 'Guardar'}</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {modalAsignar && (
                <div className="ai-overlay" onClick={() => setModalAsignar(false)}>
                    <div className="ai-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="ai-modal-head">
                            <span className="ai-modal-icon"><CalendarClock size={20} strokeWidth={1.75} /></span>
                            <div><h3 className="ai-modal-title">Asignar horario</h3><p className="ai-modal-sub">Sobrescribe turnos existentes en ese rango.</p></div>
                            <button type="button" className="ai-icon-btn" onClick={() => setModalAsignar(false)} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                        </div>
                        <form onSubmit={asignar}>
                            <div className="ai-modal-body ai-stack">
                                <div className="ai-field">
                                    <label className="ai-label">Centro de costo</label>
                                    <select className="ai-input" value={centroAsignar} onChange={(e) => cambiarCentroAsignar(e.target.value)}>
                                        <option value="">Todos los centros de costo ({equipo.length})</option>
                                        {centros.map((c) => <option key={c.clave} value={c.clave}>{c.nombre} ({c.total})</option>)}
                                    </select>
                                </div>
                                <div className="ai-field">
                                    <label className="ai-label">Plantilla <em>*</em></label>
                                    <select required className="ai-input" value={formAsignacion.plantilla_id} onChange={(e) => setFormAsignacion({ ...formAsignacion, plantilla_id: e.target.value })}>
                                        <option value="">Selecciona una plantilla</option>
                                        <OpcionesPlantilla plantillas={plantillas} centro={centroAsignar} />
                                    </select>
                                </div>
                                <div className="ai-field">
                                    <label className="ai-label">Modalidad</label>
                                    <select className="ai-input" value={formAsignacion.modalidad} onChange={(e) => setFormAsignacion({ ...formAsignacion, modalidad: e.target.value })}>
                                        <option value="">Sin cambiar (la que ya tenga el día o la del contrato)</option>
                                        {MODALIDADES.map((m) => <option key={m.valor} value={m.valor}>{m.label}</option>)}
                                    </select>
                                </div>
                                <div className="ai-form-grid">
                                    <div className="ai-field">
                                        <label className="ai-label">Desde <em>*</em></label>
                                        <input type="date" required className="ai-input" value={formAsignacion.desde} onChange={(e) => setFormAsignacion({ ...formAsignacion, desde: e.target.value })} />
                                    </div>
                                    <div className="ai-field">
                                        <label className="ai-label">Hasta <em>*</em></label>
                                        <input type="date" required className="ai-input" value={formAsignacion.hasta} min={formAsignacion.desde} onChange={(e) => setFormAsignacion({ ...formAsignacion, hasta: e.target.value })} />
                                    </div>
                                </div>
                                <div className="ai-field">
                                    <label className="ai-label">Días de la semana</label>
                                    <div className="ai-days">
                                        {DIAS_SEMANA.map((d) => (
                                            <span key={d.valor} className={formAsignacion.dias_semana.includes(d.valor) ? 'is-on' : ''} style={{ cursor: 'pointer' }} onClick={() => toggleDia(d.valor)}>{d.label}</span>
                                        ))}
                                    </div>
                                </div>
                                <div className="ai-field">
                                    <label className="ai-label">Empleados <em>*</em> ({formAsignacion.empleados.length} seleccionados)</label>
                                    <input className="ai-input" placeholder="Buscar..." value={buscarEmpleado} onChange={(e) => setBuscarEmpleado(e.target.value)} style={{ marginBottom: 6 }} />
                                    {(() => {
                                        const visibles = empleadosVisibles;
                                        const marcados = visibles.filter((emp) => formAsignacion.empleados.includes(emp.users_company_id)).length;
                                        if (visibles.length === 0) return null;
                                        return (
                                            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, marginBottom: 6, cursor: 'pointer' }}>
                                                <input
                                                    type="checkbox"
                                                    checked={marcados === visibles.length}
                                                    ref={(el) => { if (el) el.indeterminate = marcados > 0 && marcados < visibles.length; }}
                                                    onChange={() => toggleTodos(visibles)}
                                                />
                                                {buscarEmpleado.trim()
                                                    ? `Seleccionar los ${visibles.length} de la búsqueda`
                                                    : centroAsignar ? `Seleccionar todo ${nombreCentro(centroAsignar)} (${visibles.length})` : `Seleccionar todos (${visibles.length})`}
                                            </label>
                                        );
                                    })()}
                                    <div className="ai-checklist">
                                        {gruposAsignar.map((grupo) => {
                                            const marcadosGrupo = grupo.empleados.filter((emp) => formAsignacion.empleados.includes(emp.users_company_id)).length;
                                            const variosCentros = gruposAsignar.length > 1;
                                            return (
                                                <React.Fragment key={grupo.clave}>
                                                    {/* Con varios centros a la vista, cada uno tiene su "seleccionar todo". */}
                                                    {variosCentros && (
                                                        <label style={{ fontWeight: 700, fontSize: 12, marginTop: 6 }}>
                                                            <input
                                                                type="checkbox"
                                                                checked={marcadosGrupo === grupo.empleados.length}
                                                                ref={(el) => { if (el) el.indeterminate = marcadosGrupo > 0 && marcadosGrupo < grupo.empleados.length; }}
                                                                onChange={() => toggleTodos(grupo.empleados)}
                                                            />
                                                            {grupo.nombre} ({grupo.empleados.length})
                                                        </label>
                                                    )}
                                                    {grupo.empleados.map((emp) => (
                                                        <label key={emp.users_company_id} style={variosCentros ? { paddingLeft: 20 } : undefined}>
                                                            <input type="checkbox" checked={formAsignacion.empleados.includes(emp.users_company_id)} onChange={() => toggleEmpleado(emp.users_company_id)} />
                                                            {nombrePropio(emp.nombre)}
                                                        </label>
                                                    ))}
                                                </React.Fragment>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                            <div className="ai-modal-foot">
                                <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setModalAsignar(false)}>Cancelar</button>
                                <button type="submit" className="ai-btn ai-btn--primary" disabled={asignando || formAsignacion.empleados.length === 0}>
                                    {asignando ? 'Asignando...' : `Asignar a ${formAsignacion.empleados.length} persona${formAsignacion.empleados.length === 1 ? '' : 's'}`}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {celda && (
                <div className="ai-overlay" onClick={() => setCelda(null)}>
                    <div className="ai-modal ai-modal--sm" onClick={(e) => e.stopPropagation()}>
                        <div className="ai-modal-head">
                            <span className="ai-modal-icon"><CalendarClock size={20} strokeWidth={1.75} /></span>
                            <div>
                                <h3 className="ai-modal-title">{nombrePropio(celda.empleado.nombre)}</h3>
                                <p className="ai-modal-sub">{celda.fecha}{celda.empleado.centro_costo ? ` · ${celda.empleado.centro_costo}` : ''}</p>
                            </div>
                            <button type="button" className="ai-icon-btn" onClick={() => setCelda(null)} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                        </div>
                        <div className="ai-modal-body ai-stack">
                            <div className="ai-field">
                                <label className="ai-label">Plantilla</label>
                                <select className="ai-input" value={celdaPlantillaId} onChange={(e) => setCeldaPlantillaId(e.target.value)}>
                                    <option value="">Selecciona una plantilla</option>
                                    <OpcionesPlantilla plantillas={plantillas} centro={claveCentro(celda.empleado.centro_costo_id)} />
                                </select>
                            </div>
                            <div className="ai-field">
                                <label className="ai-label">Modalidad</label>
                                <select className="ai-input" value={celdaModalidad} onChange={(e) => setCeldaModalidad(e.target.value)}>
                                    <option value="">La del contrato</option>
                                    {MODALIDADES.map((m) => <option key={m.valor} value={m.valor}>{m.label}</option>)}
                                </select>
                            </div>
                        </div>
                        <div className="ai-modal-foot" style={{ flexWrap: 'wrap' }}>
                            {celda.existente && (
                                <>
                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={eliminarCelda} disabled={guardandoCelda}>Eliminar</button>
                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={marcarDescanso} disabled={guardandoCelda}>Marcar descanso</button>
                                </>
                            )}
                            <button type="button" className="ai-btn ai-btn--primary" onClick={guardarCelda} disabled={guardandoCelda || (!celdaPlantillaId && !celda.existente)} style={{ marginLeft: 'auto' }}>
                                {guardandoCelda ? 'Guardando...' : 'Guardar'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default GestionHorarios;
