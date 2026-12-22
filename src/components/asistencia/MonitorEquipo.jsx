import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Users, RefreshCw,
    User, Headphones, Coffee, Bath, Utensils, GraduationCap, Unplug, Play, CheckCircle2, Clock,
    CalendarDays, Activity, Timer, ClipboardList, Moon
} from 'lucide-react';
import { asistenciaService } from '../../services/api';
import { primeraMayuscula } from '../../utils/formatoRRHH';
import ChipInhabilitado from './ChipInhabilitado';
import { escucharAsistencia } from '../../utils/socketAsistencia';
import SelectorVistaEquipo from './SelectorVistaEquipo';
import FiltroCampaniaEquipo from './FiltroCampaniaEquipo';
import { useAlcanceEquipo, paramsAlcance, sufijoAlcance } from '../../hooks/useAlcanceEquipo';
import NovedadChip from './NovedadChip';
import { CeldaLogin, CeldaTiempoTotal, CeldasEstado } from './CeldasMonitor';
import { SelectoresCentroCargo } from './FiltroCentroCargo';
import FiltroCoordinador from './FiltroCoordinador';
import { opcionesCoordinador, coincideCoordinador } from '../../utils/coordinadoresEquipo';
import FiltroEstadoMonitor from './FiltroEstadoMonitor';
import { useFiltroCentroCargo } from '../../hooks/useFiltroCentroCargo';
import { estadoMonitor, colorMonitor, ORDEN_MONITOR, COLUMNAS_ESTADO, horaLoginDe, usaAsislock, columnasMonitor, pasaFiltroEstado } from '../../utils/monitorAsistencia';
import { useTiemposEnVivo } from '../../hooks/useTiemposEnVivo';
import {
    EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, Leyenda,
    TablaVista, AvatarVista, siguienteOrden, Pastilla, CargandoVista, VistaVacia
} from '../ui';

// Monitor del equipo del coordinador (jefe inmediato), con el diseño de Downloads/Dashboard.png: mosaicos de
// colores con los totales, leyenda y una tabla con el horario, el estado en pastilla, el tiempo total desde el
// primer login y, por estado, el acumulado del día y cuántas veces entró. La lógica de estados y tiempos es la
// de utils/monitorAsistencia.js, compartida con EquipoAsistencia (jefes y financiera).
const POLL_MS = 30000;

// Mosaicos de arriba, uno por estado de AsisLock (asistencia.md §34) y los del día. `estados` = claves de
// estadoMonitor que cuenta cada uno; un clic filtra la tabla. También son la leyenda.
const MOSAICOS = [
    { id: 'en_turno', label: 'En turno', leyenda: 'En turno', icono: User, estados: ['conectado', 'break', 'bano', 'almuerzo', 'capacitacion', 'pausa', 'desconectado'] },
    { id: 'conectado', label: 'Conectados', leyenda: 'Conectados', icono: Headphones, estados: ['conectado'] },
    { id: 'break', label: 'Break', leyenda: 'Break', icono: Coffee, estados: ['break', 'pausa'] },
    { id: 'bano', label: 'Baño', leyenda: 'Baño', icono: Bath, estados: ['bano'] },
    { id: 'almuerzo', label: 'Almuerzo', leyenda: 'Almuerzo', icono: Utensils, estados: ['almuerzo'] },
    { id: 'capacitacion', label: 'Capacitación', leyenda: 'Capacitación', icono: GraduationCap, estados: ['capacitacion'] },
    { id: 'desconectado', label: 'Desconectados', leyenda: 'Desconectados', icono: Unplug, estados: ['desconectado'] },
    { id: 'sin_iniciar', label: 'Sin iniciar', leyenda: 'Sin iniciar', icono: Play, estados: ['sin_iniciar'] },
    { id: 'finalizado', label: 'Finalizados', leyenda: 'Finalizados', icono: CheckCircle2, estados: ['finalizado'] },
    { id: 'no_llego', label: 'No han llegado', leyenda: 'No ha llegado', icono: Clock, estados: ['no_llego', 'ausente'] },
    { id: 'novedad', label: 'Con novedad', leyenda: 'Novedad RRHH', icono: ClipboardList, estados: ['novedad'] },
    { id: 'descanso', label: 'Descanso', leyenda: 'Descanso', icono: Moon, estados: ['descanso'] }
];

// "08:00 – 17:00" del turno de hoy; descanso o sin horario asignado.
// Con una novedad de asistencia aprobada (backend §103) lo dice: "Libre #12", "08:00 – 15:30 · Cambio aprobado #7".
function textoHorario(turno) {
    if (!turno) return 'Sin horario';
    const novedad = turno.novedad_asistencia;
    if (turno.es_libre) return novedad ? `Libre aprobado #${novedad.id}` : 'Libre';
    if (turno.es_descanso) return novedad ? `Descanso · Cambio aprobado #${novedad.id}` : 'Descanso';
    const hm = (t) => (t || '').slice(0, 5);
    const horas = `${hm(turno.hora_entrada)} – ${hm(turno.hora_salida)}`;
    return novedad ? `${horas} · Cambio aprobado #${novedad.id}` : horas;
}

const COLUMNAS = [
    { id: 'login', label: 'Hora Login', icono: Clock },
    { id: 'nombre', label: 'Nombre', icono: User },
    { id: 'horario', label: 'Horario', icono: CalendarDays },
    { id: 'estado', label: 'Estado', icono: Activity },
    { id: 'tiempo', label: 'Tiempo total', icono: Timer },
    ...COLUMNAS_ESTADO
];

const MonitorEquipo = () => {
    const navigate = useNavigate();
    const [equipo, setEquipo] = useState([]);
    const [cargadoEn, setCargadoEn] = useState(null);
    const [loading, setLoading] = useState(true);
    const [actualizando, setActualizando] = useState(false);
    const [error, setError] = useState(null);
    const [filtro, setFiltro] = useState(null);
    // Estado fino (Conectado, Break, No ha llegado, Sin iniciar…), combinable con los mosaicos.
    const [estadoFino, setEstadoFino] = useState('');
    const [busqueda, setBusqueda] = useState('');
    const [orden, setOrden] = useState({ col: 'nombre', asc: true });
    const pausadoRef = useRef(false);
    const { totalDe, enEstadoDe, acumuladoDe } = useTiemposEnVivo(cargadoEn);
    // El coordinador puede cambiar a todo su centro de costo, en solo consulta, para cubrir a un compañero que faltó (§98, §101).
    const { verTodas, incluirTodas, campanias, alcance, cambiarAlcance, centroCoordinador } = useAlcanceEquipo();
    const nombreCampania = alcance ? campanias.find((c) => String(c.idcampania) === alcance)?.nombre : null;

    const cargar = useCallback(async (silencioso = false) => {
        if (silencioso) setActualizando(true);
        try {
            const { data } = await asistenciaService.getEquipo(paramsAlcance(alcance, incluirTodas));
            setEquipo(data);
            setCargadoEn(Date.now());
            setError(null);
        } catch (err) {
            setError(err.response?.data?.message || 'No se pudo cargar el equipo');
        } finally {
            setLoading(false);
            setActualizando(false);
        }
    }, [alcance, incluirTodas]);

    useEffect(() => {
        cargar();
        const onVisibility = () => { pausadoRef.current = document.visibilityState !== 'visible'; };
        document.addEventListener('visibilitychange', onVisibility);
        const id = setInterval(() => { if (!pausadoRef.current) cargar(true); }, POLL_MS);
        return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisibility); };
    }, [cargar]);

    // Cada cambio de jornada del equipo llega por socket y recarga (asistencia.md §43, §57).
    useEffect(() => escucharAsistencia('asistencia:equipo', () => { cargar(true); }), [cargar]);

    // Centro de costo y cargo (§85) filtran todo: mosaicos y tabla.
    // Coordinador (§142): el coordinador elige el equipo de uno de los coordinadores de su centro de costo.
    const [filtroCoord, setFiltroCoord] = useState('');
    const coordinadores = useMemo(() => (centroCoordinador ? opcionesCoordinador(equipo) : []), [equipo, centroCoordinador]);
    const delCoordinador = useMemo(() => equipo.filter((e) => coincideCoordinador(e, filtroCoord)), [equipo, filtroCoord]);
    const filtroCC = useFiltroCentroCargo(delCoordinador);
    const filas = useMemo(() => filtroCC.filtrados.map((emp) => ({ emp, est: estadoMonitor(emp) })), [filtroCC.filtrados]);

    const conteo = useMemo(() => {
        const c = {};
        for (const m of MOSAICOS) c[m.id] = filas.filter((f) => m.estados.includes(f.est.clave)).length;
        return c;
    }, [filas]);

    const visibles = useMemo(() => {
        let lista = filas;
        const mosaico = MOSAICOS.find((m) => m.id === filtro);
        if (mosaico) lista = lista.filter((f) => mosaico.estados.includes(f.est.clave));
        lista = lista.filter((f) => pasaFiltroEstado(estadoFino, f));
        const q = busqueda.trim().toLowerCase();
        if (q) lista = lista.filter(({ emp }) => (emp.nombre || '').toLowerCase().includes(q) || emp.cedula?.includes(q));
        const valor = {
            login: (f) => horaLoginDe(f.emp) || '9',
            nombre: (f) => (f.emp.nombre || '').toUpperCase(),
            estado: (f) => ORDEN_MONITOR[f.est.clave] ?? 9,
            horario: (f) => (f.emp.turno && !f.emp.turno.es_descanso ? f.emp.turno.hora_entrada : '99'),
            tiempo: (f) => totalDe(f) ?? -1,
            ...Object.fromEntries(COLUMNAS_ESTADO.map((c) => [c.id, (f) => acumuladoDe(f, c) ?? -1]))
        }[orden.col];
        return [...lista].sort((a, b) => {
            const va = valor(a);
            const vb = valor(b);
            const cmp = typeof va === 'number' ? va - vb : va.localeCompare(vb);
            return (orden.asc ? cmp : -cmp) || (a.emp.nombre || '').localeCompare(b.emp.nombre || '');
        });
    }, [filas, filtro, estadoFino, busqueda, orden, totalDe, acumuladoDe]);

    if (loading) {
        return <div className="ai-content"><CargandoVista /></div>;
    }

    return (
        <div className="ai-content">
            <EncabezadoVista
                icono={Users}
                titulo="Equipo"
                subtitulo={alcance
                    ? `${equipo.length} persona${equipo.length === 1 ? '' : 's'} de ${nombreCampania ? primeraMayuscula(nombreCampania) : 'la campaña'} · solo consulta`
                    : centroCoordinador
                        ? `${equipo.length} persona${equipo.length === 1 ? '' : 's'} · tu equipo y ${primeraMayuscula(centroCoordinador)}`
                        : `${equipo.length} persona${equipo.length === 1 ? '' : 's'} a tu cargo`}
                enVivo
            >
                <SelectorVistaEquipo />
                {verTodas && <FiltroCampaniaEquipo alcance={alcance} campanias={campanias} onChange={cambiarAlcance} incluirTodas={incluirTodas} />}
                <button type="button" className="ai-monitor-btn" onClick={() => cargar(true)}>
                    <RefreshCw size={15} strokeWidth={2} className={actualizando ? 'animate-spin' : ''} /> Actualizar
                </button>
            </EncabezadoVista>

            {error && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{error}</p>}

            <Mosaicos>
                {MOSAICOS.map((m) => (
                    <Mosaico
                        key={m.id}
                        color={colorMonitor(m.id)}
                        icono={m.icono}
                        valor={conteo[m.id]}
                        label={m.label}
                        activo={filtro === m.id}
                        onClick={() => setFiltro((f) => (f === m.id ? null : m.id))}
                    />
                ))}
            </Mosaicos>

            <BarraFiltros>
                <CampoBusqueda value={busqueda} onChange={setBusqueda} />
                <FiltroEstadoMonitor value={estadoFino} onChange={setEstadoFino} filas={filas} />
                <FiltroCoordinador opciones={coordinadores} value={filtroCoord} onChange={setFiltroCoord} />
                <SelectoresCentroCargo filtro={filtroCC} />
                <Leyenda items={MOSAICOS.map((m) => ({ id: m.id, color: colorMonitor(m.id), label: m.leyenda }))} />
                {(filtro || estadoFino) && (
                    <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => { setFiltro(null); setEstadoFino(''); }}>
                        Ver todos ({filas.length})
                    </button>
                )}
            </BarraFiltros>

            {visibles.length === 0 ? (
                <VistaVacia icono={Users}>
                    {equipo.length === 0 ? 'No tienes personas a cargo.' : 'Nadie coincide con este filtro.'}
                </VistaVacia>
            ) : (
                <TablaVista columnas={columnasMonitor(COLUMNAS, visibles)} orden={orden} onOrdenar={(col) => setOrden(siguienteOrden(col))}>
                    {visibles.map((fila) => {
                        const { emp, est } = fila;
                        return (
                            <tr
                                key={emp.users_company_id}
                                onClick={() => navigate(`/asistencia/equipo/${emp.users_company_id}/trazabilidad${sufijoAlcance(alcance)}`)}
                                title={`${emp.nombre} · CC ${emp.cedula} — ver el detalle de hoy`}
                            >
                                <CeldaLogin emp={emp} />
                                <td className="ai-monitor-nombre">
                                    <span>
                                        <AvatarVista />
                                        {(emp.nombre || '').toUpperCase()}
                                        <NovedadChip novedad={emp.novedad} />
                                        <ChipInhabilitado id={emp.users_company_id} />
                                    </span>
                                </td>
                                <td className="ai-monitor-centro">{textoHorario(emp.turno)}</td>
                                <td className="ai-monitor-centro">
                                    <Pastilla color={colorMonitor(est.clave)} punto>{est.label}</Pastilla>
                                </td>
                                <CeldaTiempoTotal total={totalDe(fila)} />
                                <CeldasEstado fila={fila} acumuladoDe={acumuladoDe} enEstadoDe={enEstadoDe} conColumnas={visibles.some((f) => usaAsislock(f.emp))} />
                            </tr>
                        );
                    })}
                </TablaVista>
            )}
        </div>
    );
};

export default MonitorEquipo;
