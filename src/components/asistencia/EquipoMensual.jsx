import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
    Users, Clock, CalendarX, AlertTriangle, Download, CalendarRange,
    CalendarDays, CheckCircle2, Timer, ClipboardList, Moon
} from 'lucide-react';
import { asistenciaService } from '../../services/api';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import { descargarCsv } from '../../utils/csv';
import { periodoActual, nombrePeriodo } from '../../utils/reporteHorasExtra';
import { escucharCambiosEmpleados } from '../../utils/socketAsistencia';
import SelectorVistaEquipo from './SelectorVistaEquipo';
import { useBaseEquipo } from '../../utils/rutaEquipo';
import { CELDA, tardeExacto } from '../../utils/llegadaAsistencia';
import FiltroCampaniaEquipo from './FiltroCampaniaEquipo';
import EstadisticaEmpleadoModal from './EstadisticaEmpleadoModal';
import EstadisticasCentroCosto from './EstadisticasCentroCosto';
import GrillaHistorico from './GrillaHistorico';
import { COLOR_CAMBIO_TURNO } from '../../utils/novedadesAsistencia';
import { useAlcanceEquipo, paramsAlcance, sufijoAlcance, TODAS } from '../../hooks/useAlcanceEquipo';
import {
    EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, Leyenda,
    PanelVista, CargandoVista, VistaVacia
} from '../ui';

// Histórico del equipo para el jefe (asistencia.md §35): KPIs del mes, un calendario tipo heatmap
// (día × empleado) agrupado por centro de costo o por cargo y separado por semanas de lunes a domingo, y las
// estadísticas por centro de costo. Un clic en un nombre abre su estadística: torta del mes y semana por semana (§105).
// Es la segunda vista de "Equipo"; la primera es hoy en vivo (EquipoAsistencia).

const LEYENDA = ['puntual', 'tarde', 'ausente', 'novedad', 'descanso', 'libre', 'programado', 'curso_puntual', 'curso_tarde', 'pendiente'];

// Tipos de novedad de RRHH que tuvo la persona en el mes (para el distintivo y su title, §71).
const tiposNovedad = (e) => [...new Set((e.dias || []).filter((d) => d.novedad).map((d) => d.novedad.tipo))];

const AGRUPAR = [
    { id: 'centro_costo', label: 'Centro de costo' },
    { id: 'cargo', label: 'Cargo' },
    { id: 'ninguno', label: 'Sin agrupar' }
];
const SIN_DATO = { centro_costo: 'Sin centro de costo', cargo: 'Sin cargo' };

const hFmt = (min) => `${((Number(min) || 0) / 60).toLocaleString('es-CO', { maximumFractionDigits: 1 })} h`;
const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

// Los mismos totales que arma el servidor (domain/asistencia/resumenMensual.js), pero sobre las
// personas filtradas, para que los KPIs respondan a los filtros.
function totalesDe(empleados) {
    const suma = (c) => empleados.reduce((a, e) => a + (Number(e[c]) || 0), 0);
    const diasTrabajados = suma('dias_trabajados');
    return {
        empleados: empleados.length,
        dias_trabajados: diasTrabajados,
        ausencias: suma('ausencias'),
        dias_novedad: suma('dias_novedad'),
        dias_descanso: suma('dias_descanso'),
        dias_tarde: suma('dias_tarde'),
        porcentaje_puntualidad: diasTrabajados > 0 ? Math.round((suma('dias_puntuales') / diasTrabajados) * 100) : null,
        ...Object.fromEntries(['minutos_trabajados', 'minutos_extra', 'minutos_bano', 'minutos_break', 'minutos_almuerzo', 'minutos_capacitacion']
            .map((c) => [c, suma(c)]))
    };
}

const opciones = (empleados, campo) => [...new Set(empleados.map((e) => e[campo] || SIN_DATO[campo]))]
    .sort((a, b) => a.localeCompare(b));

const EquipoMensual = () => {
    const baseEquipo = useBaseEquipo();
    const [searchParams, setSearchParams] = useSearchParams();
    const periodo = searchParams.get('periodo') || periodoActual();
    const [datos, setDatos] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [busqueda, setBusqueda] = useState('');
    const [filtroCentro, setFiltroCentro] = useState('');
    const [filtroCargo, setFiltroCargo] = useState('');
    const [agrupar, setAgrupar] = useState('centro_costo');
    // Persona cuya estadística está abierta (clic en su nombre, §105).
    const [abierto, setAbierto] = useState(null);
    // Director de Tecnología (§68): su equipo o una campaña. El histórico va campaña por campaña:
    // "Todas las campañas" de la vista Hoy aquí es su equipo.
    const { verTodas, campanias, alcance: alcanceUrl, cambiarAlcance, centroCoordinador } = useAlcanceEquipo();
    const alcance = alcanceUrl === TODAS ? '' : alcanceUrl;
    const nombreCampania = alcance ? primeraMayuscula(campanias.find((c) => String(c.idcampania) === alcance)?.nombre || 'Campaña') : null;

    // `silencioso`: recarga en vivo (aviso de un cambio de jornada) sin spinner ni borrar la tabla.
    const cargar = useCallback(async (silencioso = false) => {
        if (!silencioso) setLoading(true);
        setError(null);
        try {
            const { data } = await asistenciaService.getResumenMensualEquipo(periodo, paramsAlcance(alcance, false));
            setDatos(data);
        } catch (err) {
            // Una recarga en vivo que falla deja la tabla que ya se veía.
            if (silencioso) return;
            setDatos(null);
            setError(err.response?.data?.message || 'No se pudo cargar el resumen del equipo');
        } finally {
            setLoading(false);
        }
    }, [periodo, alcance]);

    const cambiarCampania = (valor) => {
        setFiltroCentro('');
        setFiltroCargo('');
        cambiarAlcance(valor);
    };

    useEffect(() => { cargar(); }, [cargar]);

    // En vivo solo el mes en curso (el único que cambia); la ráfaga de avisos se agrupa en 5 s.
    useEffect(() => {
        if (periodo !== periodoActual()) return undefined;
        return escucharCambiosEmpleados(() => { cargar(true); }, 5000);
    }, [periodo, cargar]);

    const hoy = hoyBogota();
    const todos = useMemo(() => datos?.empleados ?? [], [datos]);
    const centros = useMemo(() => opciones(todos, 'centro_costo'), [todos]);
    const cargos = useMemo(() => opciones(todos, 'cargo'), [todos]);

    // Las estadísticas por centro de costo usan la búsqueda y el cargo, pero no el centro (un clic en uno lo elige).
    const sinFiltroCentro = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return todos.filter((e) => (!q || String(e.nombre || '').toLowerCase().includes(q) || String(e.documento || '').includes(q))
            && (!filtroCargo || (e.cargo || SIN_DATO.cargo) === filtroCargo));
    }, [todos, busqueda, filtroCargo]);
    const empleados = useMemo(
        () => sinFiltroCentro.filter((e) => !filtroCentro || (e.centro_costo || SIN_DATO.centro_costo) === filtroCentro),
        [sinFiltroCentro, filtroCentro]
    );

    const grupos = useMemo(() => {
        if (agrupar === 'ninguno') return [{ nombre: null, empleados }];
        const mapa = new Map();
        for (const e of empleados) {
            const clave = e[agrupar] || SIN_DATO[agrupar];
            if (!mapa.has(clave)) mapa.set(clave, []);
            mapa.get(clave).push(e);
        }
        return [...mapa.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([nombre, lista]) => ({ nombre, empleados: lista }));
    }, [empleados, agrupar]);

    const totales = useMemo(() => totalesDe(empleados), [empleados]);
    // Debajo del nombre va el dato por el que no se agrupa (si se agrupa por centro, el cargo, y al revés).
    // El centro de costo es un código y va tal cual; el cargo, con mayúscula inicial.
    const detalle = (e) => {
        const cargo = e.cargo ? primeraMayuscula(e.cargo) : '';
        if (agrupar === 'cargo') return e.centro_costo || '';
        if (agrupar === 'centro_costo') return cargo;
        return [e.centro_costo, cargo].filter(Boolean).join(' · ');
    };

    const exportar = () => {
        const cuerpo = empleados.map((e, i) => [
            i + 1, e.documento, nombrePropio(e.nombre), e.centro_costo || '', e.cargo || '',
            e.dias_trabajados, e.ausencias, e.dias_novedad || 0, tiposNovedad(e).join(' / '), e.dias_tarde, e.minutos_tarde > 0 ? tardeExacto(e.segundos_tarde, e.minutos_tarde) : '',
            e.porcentaje_puntualidad ?? '', hFmt(e.minutos_trabajados), hFmt(e.minutos_extra),
            hFmt(e.minutos_bano), hFmt(e.minutos_break), hFmt(e.minutos_almuerzo), hFmt(e.minutos_capacitacion)
        ]);
        descargarCsv(
            `equipo_mensual_${periodo}.csv`,
            ['N°', 'Documento', 'Empleado', 'Centro de costo', 'Cargo', 'Días trab.', 'Ausencias', 'Días con novedad', 'Novedades', 'Días tarde', 'Tiempo tarde',
                'Puntualidad %', 'H. trabajadas', 'H. extra', 'Baño', 'Break', 'Almuerzo', 'Capacitación'],
            cuerpo
        );
    };

    const filtrando = Boolean(busqueda || filtroCentro || filtroCargo);
    const cerrarEstadistica = useCallback(() => setAbierto(null), []);

    return (
        <div className="ai-content">
            <EncabezadoVista
                icono={Users}
                titulo="Equipo"
                subtitulo={`Histórico · ${nombrePeriodo(periodo)}${nombreCampania ? ` · ${nombreCampania} · solo consulta` : ''}${centroCoordinador ? ` · tu equipo y ${primeraMayuscula(centroCoordinador)}` : ''}${datos ? ` · ${filtrando ? `${empleados.length} de ${todos.length}` : todos.length} ${todos.length === 1 ? 'persona' : 'personas'}` : ''}`}
            >
                <SelectorVistaEquipo />
                {verTodas && (
                    <FiltroCampaniaEquipo alcance={alcance} campanias={campanias} onChange={cambiarCampania} incluirTodas={false} />
                )}
                <input
                    type="month" className="ai-monitor-btn ai-monitor-mes" value={periodo} max={periodoActual()}
                    onChange={(e) => e.target.value && setSearchParams((prev) => {
                        const params = new URLSearchParams(prev);
                        params.set('periodo', e.target.value);
                        return params;
                    })} aria-label="Mes"
                />
                <button type="button" className="ai-monitor-btn" onClick={exportar} disabled={empleados.length === 0}>
                    <Download size={15} strokeWidth={2} /> Exportar
                </button>
            </EncabezadoVista>

            {loading ? (
                <CargandoVista />
            ) : error ? (
                <VistaVacia error>{error}</VistaVacia>
            ) : todos.length === 0 ? (
                <VistaVacia icono={CalendarRange}>
                    {nombreCampania ? `${nombreCampania} no tiene personal activo` : `No tienes empleados a cargo con datos en ${nombrePeriodo(periodo).toLowerCase()}`}.
                </VistaVacia>
            ) : (
                <>
                    {/* KPIs del mes en mosaicos, con los colores de los estados de la vista Hoy. */}
                    <Mosaicos>
                        <Mosaico color="conectado" icono={CheckCircle2} valor={totales.porcentaje_puntualidad != null ? `${totales.porcentaje_puntualidad}%` : '—'} label="Puntualidad" />
                        <Mosaico color="en_turno" icono={Users} valor={totales.dias_trabajados} label="Días trabajados" />
                        <Mosaico color="bano" icono={Timer} valor={hFmt(totales.minutos_trabajados)} label="Horas trabajadas" />
                        <Mosaico color="no_llego" icono={CalendarX} valor={totales.ausencias} label="Ausencias" />
                        <Mosaico color="novedad" icono={ClipboardList} valor={totales.dias_novedad} label="Días con novedad" />
                        <Mosaico color="descanso" icono={Moon} valor={totales.dias_descanso || 0} label="Días de descanso" />
                        <Mosaico color="almuerzo" icono={AlertTriangle} valor={totales.dias_tarde} label="Días tarde" />
                        <Mosaico color="capacitacion" icono={Clock} valor={hFmt(totales.minutos_extra)} label="Horas extra" />
                    </Mosaicos>

                    <BarraFiltros>
                        <CampoBusqueda value={busqueda} onChange={setBusqueda} />
                        <select className="ai-input ai-monitor-select" value={filtroCentro} onChange={(e) => setFiltroCentro(e.target.value)} aria-label="Centro de costo">
                            <option value="">Todos los centros de costo ({centros.length})</option>
                            {centros.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                        <select className="ai-input ai-monitor-select" value={filtroCargo} onChange={(e) => setFiltroCargo(e.target.value)} aria-label="Cargo">
                            <option value="">Todos los cargos ({cargos.length})</option>
                            {cargos.map((c) => <option key={c} value={c}>{primeraMayuscula(c)}</option>)}
                        </select>
                        <span className="ai-muted" style={{ fontSize: 12, marginLeft: 'auto' }}>Agrupar por</span>
                        <div className="ai-seg">
                            {AGRUPAR.map((a) => (
                                <span key={a.id} className={agrupar === a.id ? 'is-active' : ''} style={{ cursor: 'pointer' }} onClick={() => setAgrupar(a.id)}>{a.label}</span>
                            ))}
                        </div>
                    </BarraFiltros>

                    <PanelVista
                        icono={CalendarDays}
                        titulo="Calendario del mes"
                        extra={<Leyenda enPanel ariaLabel="Colores del calendario" items={[...LEYENDA.map((k) => ({ id: k, fondo: CELDA[k].bg, label: CELDA[k].label })), { id: 'punto', fondo: `radial-gradient(circle at 75% 25%, ${COLOR_CAMBIO_TURNO} 0 3px, var(--border) 3.5px)`, label: 'Trabajado con cambio de turno' }]} />}
                    >
                        {empleados.length === 0 ? (
                            <div className="ai-empty"><p>Nadie coincide con los filtros.</p></div>
                        ) : (
                            <GrillaHistorico
                                periodo={periodo} hoy={hoy} grupos={grupos}
                                etiquetaGrupo={(n) => (agrupar === 'cargo' ? primeraMayuscula(n) : n)}
                                subtitulo={detalle}
                                onNombre={setAbierto}
                                hrefDia={(e, fecha) => `${baseEquipo}/equipo/${e.users_company_id}/trazabilidad?fecha=${fecha}${sufijoAlcance(alcance, '&')}`}
                            />
                        )}
                    </PanelVista>

                    {sinFiltroCentro.length > 0 && (
                        <EstadisticasCentroCosto
                            empleados={sinFiltroCentro} periodo={periodo} hoy={hoy}
                            activo={filtroCentro} onElegir={setFiltroCentro}
                        />
                    )}

                    {abierto && (
                        <EstadisticaEmpleadoModal
                            empleado={abierto} periodo={periodo} hoy={hoy} onClose={cerrarEstadistica}
                            hrefDia={(fecha) => `${baseEquipo}/equipo/${abierto.users_company_id}/trazabilidad?fecha=${fecha}${sufijoAlcance(alcance, '&')}`}
                        />
                    )}
                </>
            )}
        </div>
    );
};

export default EquipoMensual;
