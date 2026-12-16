import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Users, Download, CalendarRange } from 'lucide-react';
import { asistenciaService } from '../../services/api';
import { primeraMayuscula } from '../../utils/formatoRRHH';
import { guardarRespuesta, mensajeDeErrorBlob } from '../../utils/descargaExcel';
import { periodoActual, nombrePeriodo } from '../../utils/reporteHorasExtra';
import { escucharCambiosEmpleados } from '../../utils/socketAsistencia';
import SelectorVistaEquipo from './SelectorVistaEquipo';
import { useBaseEquipo } from '../../utils/rutaEquipo';
import { totalesDeEmpleados } from '../../utils/historicoVisual';
import { KpisHistorico, SelectorMes } from './KpisHistorico';
import FiltroCampaniaEquipo from './FiltroCampaniaEquipo';
import EstadisticaEmpleadoModal from './EstadisticaEmpleadoModal';
import EstadisticasCentroCosto from './EstadisticasCentroCosto';
import GrillaHistorico from './GrillaHistorico';
import FiltroCoordinador from './FiltroCoordinador';
import { opcionesCoordinador, coincideCoordinador } from '../../utils/coordinadoresEquipo';
import { useAlcanceEquipo, paramsAlcance, sufijoAlcance, TODAS } from '../../hooks/useAlcanceEquipo';
import { EncabezadoVista, CampoBusqueda, CargandoVista, VistaVacia } from '../ui';

// Histórico del equipo para el jefe (asistencia.md §35): KPIs del mes, un calendario tipo heatmap
// (día × empleado) agrupado por centro de costo o por cargo y separado por semanas de lunes a domingo, y las
// estadísticas por centro de costo. Un clic en un nombre abre su estadística: torta del mes y semana por semana (§105).
// Es la segunda vista de "Equipo"; la primera es hoy en vivo (EquipoAsistencia).

const AGRUPAR = [
    { id: 'centro_costo', label: 'Centro de costo' },
    { id: 'cargo', label: 'Cargo' },
    { id: 'ninguno', label: 'Sin agrupar' }
];
const SIN_DATO = { centro_costo: 'Sin centro de costo', cargo: 'Sin cargo' };

const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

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
    // KPI pulsado: resalta esos días en la grilla (§140).
    const [resaltar, setResaltar] = useState(null);
    const [filtroCentro, setFiltroCentro] = useState('');
    const [filtroCargo, setFiltroCargo] = useState('');
    // Coordinador (§142): el coordinador elige el equipo de uno de los coordinadores de su centro de costo.
    const [filtroCoord, setFiltroCoord] = useState('');
    const [agrupar, setAgrupar] = useState('centro_costo');
    // Persona cuya estadística está abierta (clic en su nombre, §105) y el botón que la abrió (recupera el foco).
    const [abierto, setAbierto] = useState(null);
    const abrirEstadistica = useCallback((e, origen) => setAbierto({ e, origen }), []);
    // Clic en una celda del mapa de calor (§106.1): ese centro y esa semana abierta en la grilla.
    const [pedidoSemana, setPedidoSemana] = useState(null);
    const irASemana = useCallback((centro, lunes) => {
        setFiltroCentro(centro);
        setPedidoSemana({ periodo, lunes, t: Date.now() });
    }, [periodo]);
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
    const coordinadores = useMemo(() => (centroCoordinador ? opcionesCoordinador(todos) : []), [todos, centroCoordinador]);

    // Las estadísticas por centro de costo usan la búsqueda y el cargo, pero no el centro (un clic en uno lo elige).
    const sinFiltroCentro = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return todos.filter((e) => (!q || String(e.nombre || '').toLowerCase().includes(q) || String(e.documento || '').includes(q))
            && (!filtroCargo || (e.cargo || SIN_DATO.cargo) === filtroCargo)
            && coincideCoordinador(e, filtroCoord));
    }, [todos, busqueda, filtroCargo, filtroCoord]);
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

    const totales = useMemo(() => totalesDeEmpleados(empleados), [empleados]);
    // Debajo del nombre va el dato por el que no se agrupa (si se agrupa por centro, el cargo, y al revés).
    // El centro de costo es un código y va tal cual; el cargo, con mayúscula inicial.
    const detalle = (e) => {
        const cargo = e.cargo ? primeraMayuscula(e.cargo) : '';
        if (agrupar === 'cargo') return e.centro_costo || '';
        if (agrupar === 'centro_costo') return cargo;
        return [e.centro_costo, cargo].filter(Boolean).join(' · ');
    };

    // Excel del mes día a día por empleado (backend §141): hojas Agentes (AsisLock + primera y última del biométrico)
    // y Biométrico (staff y personal de solo molinete), de todo lo que ve en el histórico.
    const [descargando, setDescargando] = useState(false);
    const [errorDescarga, setErrorDescarga] = useState(null);
    const exportar = async () => {
        setDescargando(true);
        setErrorDescarga(null);
        try {
            guardarRespuesta(await asistenciaService.exportarResumenMensualEquipo(periodo, paramsAlcance(alcance, false)), `asistencia_equipo_${periodo}.xlsx`);
        } catch (err) {
            setErrorDescarga(await mensajeDeErrorBlob(err));
        } finally {
            setDescargando(false);
        }
    };

    const filtrando = Boolean(busqueda || filtroCentro || filtroCargo || filtroCoord);
    const cerrarEstadistica = useCallback(() => setAbierto(null), []);

    return (
        <div className="ai-content">
            <EncabezadoVista
                icono={Users}
                titulo="Equipo"
                subtitulo={`Histórico · ${nombrePeriodo(periodo)}${nombreCampania ? ` · ${nombreCampania} · solo consulta` : ''}${centroCoordinador ? ` · tu equipo y ${primeraMayuscula(centroCoordinador)}` : ''}${datos ? ` · ${filtrando ? `${empleados.length} de ${todos.length}` : todos.length} ${todos.length === 1 ? 'persona' : 'personas'}` : ''}`}
            >
                {verTodas && (
                    <FiltroCampaniaEquipo alcance={alcance} campanias={campanias} onChange={cambiarCampania} incluirTodas={false} />
                )}
                {/* Caja con las vistas, el mes en español y Exportar (kit final, §109). */}
                <div className="hist-cabecera">
                    <SelectorVistaEquipo />
                    <SelectorMes periodo={periodo} maximo={periodoActual()} onChange={(valor) => setSearchParams((prev) => {
                        const params = new URLSearchParams(prev);
                        params.set('periodo', valor);
                        return params;
                    })} />
                    <button type="button" className="hist-cab-btn" onClick={exportar} disabled={descargando || todos.length === 0}
                        title="Excel del mes día a día por empleado: agentes con AsisLock y biométrico, y personal de solo biométrico">
                        <Download size={15} strokeWidth={2} /> {descargando ? 'Descargando…' : 'Exportar'}
                    </button>
                </div>
            </EncabezadoVista>

            {errorDescarga && <div role="alert" style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 10, background: '#fde0e0', color: '#8a1c1c', fontSize: 13 }}>{errorDescarga}</div>}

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
                    {/* KPIs del mes en una franja (§106); responden a los filtros. */}
                    <KpisHistorico t={totales} enCurso={periodo === periodoActual()} resaltar={resaltar} onResaltar={setResaltar} />

                    <div className="hist-filtros">
                        <CampoBusqueda value={busqueda} onChange={setBusqueda} />
                        <FiltroCoordinador opciones={coordinadores} value={filtroCoord} onChange={setFiltroCoord} />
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
                    </div>

                    {empleados.length === 0 ? (
                        <div className="hist-panel"><div className="ai-empty"><p>Nadie coincide con los filtros.</p></div></div>
                    ) : (
                        <GrillaHistorico
                            periodo={periodo} hoy={hoy} grupos={grupos}
                            etiquetaGrupo={(n) => (agrupar === 'cargo' ? primeraMayuscula(n) : n)}
                            subtitulo={detalle}
                            onNombre={abrirEstadistica} pedido={pedidoSemana} resaltar={resaltar} onResaltar={setResaltar}
                            hrefDia={(e, fecha) => `${baseEquipo}/equipo/${e.users_company_id}/trazabilidad?fecha=${fecha}${sufijoAlcance(alcance, '&')}`}
                        />
                    )}

                    {sinFiltroCentro.length > 0 && (
                        <EstadisticasCentroCosto
                            empleados={sinFiltroCentro} periodo={periodo} hoy={hoy}
                            activo={filtroCentro} onElegir={setFiltroCentro} onIrASemana={irASemana}
                        />
                    )}

                    {abierto && (
                        <EstadisticaEmpleadoModal
                            empleado={abierto.e} origen={abierto.origen} periodo={periodo} hoy={hoy} onClose={cerrarEstadistica}
                            hrefDia={(fecha) => `${baseEquipo}/equipo/${abierto.e.users_company_id}/trazabilidad?fecha=${fecha}${sufijoAlcance(alcance, '&')}`}
                        />
                    )}
                </>
            )}
        </div>
    );
};

export default EquipoMensual;
