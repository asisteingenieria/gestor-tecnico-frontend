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
import { CELDA, claseDia, tardeExacto } from '../../utils/llegadaAsistencia';
import FiltroCampaniaEquipo from './FiltroCampaniaEquipo';
import EstadisticaEmpleadoModal from './EstadisticaEmpleadoModal';
import EstadisticasCentroCosto from './EstadisticasCentroCosto';
import { semanasDelMes, esLunes } from '../../utils/historicoSemanas';
import { textoNovedadAprobada, COLOR_CAMBIO_TURNO } from '../../utils/novedadesAsistencia';
import { useAlcanceEquipo, paramsAlcance, sufijoAlcance, TODAS } from '../../hooks/useAlcanceEquipo';
import {
    EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, Leyenda,
    PanelVista, CargandoVista, VistaVacia
} from '../ui';

// Histórico del equipo para el jefe (asistencia.md §35): KPIs del mes, un calendario tipo heatmap
// (día × empleado) agrupado por centro de costo o por cargo y separado por semanas de lunes a domingo, y las
// estadísticas por centro de costo. Un clic en un nombre abre su estadística: torta del mes y semana por semana (§105).
// Es la segunda vista de "Equipo"; la primera es hoy en vivo (EquipoAsistencia).

const AZUL = 'var(--primary)';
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

function diasDelMes(periodo) {
    const [a, m] = periodo.split('-').map(Number);
    const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return Array.from({ length: total }, (_, i) => {
        const d = i + 1;
        const fecha = `${periodo}-${String(d).padStart(2, '0')}`;
        const finde = [0, 6].includes(new Date(`${fecha}T00:00:00Z`).getUTCDay());
        return { d, fecha, finde };
    });
}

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

    const dias = useMemo(() => diasDelMes(periodo), [periodo]);
    const semanas = useMemo(() => semanasDelMes(periodo), [periodo]);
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

    const porFecha = (e) => {
        const mapa = {};
        for (const d of e.dias || []) mapa[d.fecha] = d;
        return mapa;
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
                            <div style={{ overflowX: 'auto', padding: '4px 12px 12px' }}>
                                <table className="ai-mes-grid" style={{ borderCollapse: 'separate', borderSpacing: 2, fontSize: 11, width: '100%' }}>
                                    <thead>
                                        {/* Semanas de lunes a domingo (§105): la que cruza de mes muestra su rango completo. */}
                                        <tr>
                                            <th style={{ position: 'sticky', left: 0, background: 'var(--surface-100)', zIndex: 1 }} />
                                            {semanas.map((s) => (
                                                <th key={s.lunes} colSpan={s.enMes.length} title={`Semana ${s.numero}: ${s.etiqueta}`} style={{
                                                    fontSize: 10, fontWeight: 700, color: 'var(--mon-ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                                    background: s.numero % 2 ? 'var(--surface-0)' : 'transparent', borderRadius: 4, padding: '2px 4px',
                                                    borderLeft: esLunes(s.enMes[0]) && s.enMes[0] !== dias[0].fecha ? '2px solid var(--border)' : undefined
                                                }}>
                                                    {s.enMes.length >= 3 ? `Sem ${s.numero} · ${s.etiqueta}` : `S${s.numero}`}
                                                </th>
                                            ))}
                                        </tr>
                                        <tr>
                                            <th style={{ position: 'sticky', left: 0, background: 'var(--surface-100)', textAlign: 'left', zIndex: 1, minWidth: 190, color: 'var(--mon-ink)' }}>Empleado</th>
                                            {dias.map((d) => {
                                                const esHoy = d.fecha === hoy;
                                                return (
                                                    <th key={d.d} title={esHoy ? 'Hoy' : undefined} style={{
                                                        minWidth: 18, textAlign: 'center', borderRadius: 4,
                                                        borderLeft: esLunes(d.fecha) && d.d !== 1 ? '2px solid var(--border)' : undefined,
                                                        color: esHoy ? '#fff' : d.finde ? 'var(--ink-subtle)' : 'var(--mon-ink)',
                                                        background: esHoy ? AZUL : undefined,
                                                        fontWeight: d.finde && !esHoy ? 400 : 700
                                                    }}>{d.d}</th>
                                                );
                                            })}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {grupos.map((g) => (
                                            <React.Fragment key={g.nombre || 'todos'}>
                                                {g.nombre && (
                                                    <tr>
                                                        <td colSpan={dias.length + 1} className="ai-monitor-grupo" style={{ borderRadius: 6 }}>
                                                            <span style={{ position: 'sticky', left: 6 }}>
                                                                {agrupar === 'cargo' ? primeraMayuscula(g.nombre) : g.nombre}
                                                                <span className="ai-monitor-grupo-n"> · {g.empleados.length} {g.empleados.length === 1 ? 'persona' : 'personas'}</span>
                                                            </span>
                                                        </td>
                                                    </tr>
                                                )}
                                                {g.empleados.map((e) => {
                                                    const mapa = porFecha(e);
                                                    const sub = detalle(e);
                                                    return (
                                                        <tr key={e.users_company_id}>
                                                            <td style={{ position: 'sticky', left: 0, background: 'var(--surface-100)', zIndex: 1, whiteSpace: 'nowrap', maxWidth: 210, overflow: 'hidden', textOverflow: 'ellipsis', padding: '2px 6px 2px 0', color: 'var(--mon-ink)' }}
                                                                title={[nombrePropio(e.nombre), e.cargo && primeraMayuscula(e.cargo), e.centro_costo, e.jefe_area && `Jefe: ${nombrePropio(e.jefe_area)}`, 'Clic para ver su estadística'].filter(Boolean).join(' · ')}>
                                                                {/* Clic en el nombre: su estadística del mes y por semana (§105). */}
                                                                <button type="button" onClick={() => setAbierto(e)}
                                                                    style={{ all: 'unset', cursor: 'pointer', display: 'block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 700, textDecoration: 'underline', textDecorationColor: 'var(--border)', textUnderlineOffset: 2 }}>{nombrePropio(e.nombre)}</div>
                                                                    {sub && <div className="ai-muted" style={{ fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</div>}
                                                                </button>
                                                            </td>
                                                            {dias.map((d) => {
                                                                const celda = mapa[d.fecha];
                                                                const clase = claseDia(celda);
                                                                const cfg = clase ? CELDA[clase] : null;
                                                                const titulo = celda
                                                                    ? `${d.fecha} · ${cfg?.label}${celda.minutos_tarde > 0 ? ` (+${tardeExacto(celda.segundos_tarde, celda.minutos_tarde)})` : ''}${celda.novedad ? ` · ${celda.novedad.tipo}` : ''}${celda.novedad_asistencia && clase !== 'programado' ? ` · ${textoNovedadAprobada(celda.novedad_asistencia)}` : ''}${clase === 'programado' ? ` · #${celda.novedad_asistencia.id} · ${celda.novedad_asistencia.hora_entrada}–${celda.novedad_asistencia.hora_salida}` : ''}`
                                                                    : `${d.fecha} · sin jornada`;
                                                                // Punto azul: día con jornada cuyo turno salió de un cambio de turno aprobado (§103.2).
                                                                const conCambio = celda?.novedad_asistencia?.tipo === 'cambio_turno' && clase !== 'programado';
                                                                return (
                                                                    <td key={d.d} style={{ padding: 0, borderLeft: esLunes(d.fecha) && d.d !== 1 ? '2px solid var(--border)' : undefined, paddingLeft: esLunes(d.fecha) && d.d !== 1 ? 2 : 0 }}>
                                                                        <Link
                                                                            to={`${baseEquipo}/equipo/${e.users_company_id}/trazabilidad?fecha=${d.fecha}${sufijoAlcance(alcance, '&')}`}
                                                                            title={titulo}
                                                                            style={{
                                                                                display: 'block', width: '100%', minWidth: 16, height: 20, borderRadius: 4, position: 'relative',
                                                                                background: cfg ? cfg.bg : 'transparent',
                                                                                border: cfg ? 'none' : '1px dashed var(--border)', margin: '0 auto',
                                                                                boxShadow: d.fecha === hoy ? `0 0 0 1.5px ${AZUL}` : undefined
                                                                            }}
                                                                            aria-label={titulo}
                                                                        >
                                                                            {conCambio && (
                                                                                <span aria-hidden="true" style={{ position: 'absolute', top: -2, right: -2, width: 7, height: 7, borderRadius: '50%', background: COLOR_CAMBIO_TURNO, boxShadow: '0 0 0 1.5px var(--surface-100)' }} />
                                                                            )}
                                                                        </Link>
                                                                    </td>
                                                                );
                                                            })}
                                                        </tr>
                                                    );
                                                })}
                                            </React.Fragment>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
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
