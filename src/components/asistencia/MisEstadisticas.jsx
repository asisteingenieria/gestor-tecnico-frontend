import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, CalendarDays, BarChart3, Clock, AlertTriangle, Timer, PieChart, CalendarRange, RefreshCw, Home, LogIn, LogOut } from 'lucide-react';
import { EncabezadoVista, Mosaicos, Mosaico, PanelVista, CargandoVista, VistaVacia, TONO } from '../ui';
import { tardeExacto } from '../../utils/llegadaAsistencia';
import { useAuth } from '../../context/AuthContext';
import { asistenciaService } from '../../services/api';
import { formatearDuracion } from '../../utils/tiempoAsistencia';

const DIAS_LABEL = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MESES_LABEL = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const META_MIN = 480; // 8 h — referencia visual fija del diseño, no un dato por empleado
const UMBRAL_NAVY_MIN = 510; // 8.5 h

function hoyIso() {
    return new Date().toISOString().slice(0, 10);
}
function aIso(d) {
    return d.toISOString().slice(0, 10);
}
function inicioSemana() {
    const d = new Date();
    const dia = (d.getDay() + 6) % 7; // lunes = 0
    d.setDate(d.getDate() - dia);
    return aIso(d);
}
function inicioMes() {
    const d = new Date();
    return aIso(new Date(d.getFullYear(), d.getMonth(), 1));
}
function inicioTrimestre() {
    const d = new Date();
    const mesTrimestre = Math.floor(d.getMonth() / 3) * 3;
    return aIso(new Date(d.getFullYear(), mesTrimestre, 1));
}

const PERIODOS = [
    { id: 'semana', label: 'Semana', desde: inicioSemana },
    { id: 'mes', label: 'Este mes', desde: inicioMes },
    { id: 'trimestre', label: 'Trimestre', desde: inicioTrimestre }
];

// Ajuste de la primera marcación del molinete (backend asistencia.md §118): solo se muestra a los cargos permitidos
// (Director de Tecnología). Trae su cédula por defecto y puede escribir cualquier otra (§118.1); elige el día y el
// Gestor toma la hora corregida en ZKBio.
const TIPO_NOVEDAD_ASISTENCIA = { cambio_turno: 'Cambio de turno', intercambio: 'Intercambio', libre: 'Libre' };

// Línea del horario del día (§120): "08:00–17:00 · Virtual", "Descanso" o "Libre".
function textoHorario(h) {
    if (!h) return null;
    if (h.es_libre) return 'Libre';
    if (h.es_descanso) return 'Descanso';
    const modalidad = h.modalidad === 'virtual' ? ' · Virtual' : '';
    return `${h.hora_entrada}–${h.hora_salida}${modalidad}`;
}

const hora = (texto) => (texto ? texto.slice(11, 19) : '—');

const AjusteMolinete = ({ onAjustado }) => {
    const [permiso, setPermiso] = useState(null);
    const [fecha, setFecha] = useState(hoyIso());
    const [cedula, setCedula] = useState('');
    const [enviando, setEnviando] = useState(false);
    const [resultado, setResultado] = useState(null);
    const [error, setError] = useState(null);

    useEffect(() => {
        asistenciaService.getMiAjusteMolinete()
            .then(({ data }) => { setPermiso(data); setCedula(data.cedula || ''); })
            .catch(() => setPermiso(null));
    }, []);

    if (!permiso?.permitido) return null;

    const ajustar = async () => {
        setEnviando(true);
        setError(null);
        setResultado(null);
        try {
            const { data } = await asistenciaService.ajustarMiPrimeraMarcacion(fecha, cedula.trim());
            setResultado(data);
            if (data.ajustado && data.empleado?.cedula === permiso.cedula) onAjustado?.();
        } catch (err) {
            setError(err.response?.data?.message || 'No se pudo ajustar la marcación');
        } finally {
            setEnviando(false);
        }
    };

    return (
        <PanelVista icono={RefreshCw} titulo="Ajustar marcación del molinete">
            <div className="ai-panel-body">
                <p style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 0 }}>
                    Si la primera marcación del día se corrigió en el biométrico, aquí el Gestor toma la hora corregida.
                    Viene con tu cédula; puedes escribir la de otra persona. Puede tardar unos segundos.
                </p>
                <div className="ai-monitor-barra" style={{ padding: 0 }}>
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Cédula
                        <input type="text" inputMode="numeric" className="ai-input" style={{ width: 140, flex: 'none' }} value={cedula}
                            onChange={(e) => { setCedula(e.target.value.replace(/[^0-9A-Za-z]/g, '')); setResultado(null); setError(null); }} />
                    </label>
                    {cedula !== permiso.cedula && (
                        <button type="button" className="ai-monitor-btn" onClick={() => { setCedula(permiso.cedula); setResultado(null); setError(null); }}>
                            Mi cédula
                        </button>
                    )}
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Fecha
                        <input type="date" className="ai-input" style={{ width: 'auto', flex: 'none' }} value={fecha} max={hoyIso()}
                            onChange={(e) => { setFecha(e.target.value); setResultado(null); setError(null); }} />
                    </label>
                    <button type="button" className="ai-monitor-btn" disabled={enviando || !fecha || !cedula.trim()} onClick={ajustar}>
                        {enviando ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                        {enviando ? 'Consultando el molinete…' : 'Ajustar'}
                    </button>
                </div>
                {error && <p style={{ marginTop: 10, fontSize: 13, color: 'var(--danger)' }}>{error}</p>}
                {resultado && (
                    <p style={{ marginTop: 10, fontSize: 13, color: resultado.ajustado ? 'var(--success)' : 'var(--ink-muted)' }}>
                        {resultado.ajustado
                            ? `Listo: la entrada de la cédula ${resultado.empleado?.cedula} del ${resultado.fecha} pasó de ${hora(resultado.antes?.hora)} a ${hora(resultado.despues?.hora)}.`
                            : 'La marcación del Gestor ya coincide con la del molinete; no hubo cambios.'}
                    </p>
                )}
            </div>
        </PanelVista>
    );
};

// Trabajo en casa (backend asistencia.md §164): quien está en el parámetro marca entrada y salida aquí los sábados o
// los días que su malla dice "Trabajo en casa". Si no marca la salida, se cierra sola media hora después del turno, a
// la hora de salida programada. A los demás no se les muestra nada.
const MarcajeCasa = ({ onMarcado }) => {
    const [estado, setEstado] = useState(null);
    const [enviando, setEnviando] = useState(false);
    const [error, setError] = useState(null);

    useEffect(() => {
        asistenciaService.getMarcajeCasa().then(({ data }) => setEstado(data)).catch(() => setEstado(null));
    }, []);

    if (!estado?.disponible) return null;

    const marcar = async (accion) => {
        setEnviando(true);
        setError(null);
        try {
            const { data } = accion === 'entrada' ? await asistenciaService.marcarEntradaCasa() : await asistenciaService.marcarSalidaCasa();
            setEstado(data);
            onMarcado?.();
        } catch (err) {
            setError(err.response?.data?.message || 'No se pudo marcar');
        } finally {
            setEnviando(false);
        }
    };

    return (
        <PanelVista icono={Home} titulo="Trabajo en casa hoy">
            <div className="ai-panel-body">
                <p style={{ fontSize: 13, color: 'var(--ink-muted)', marginTop: 0 }}>
                    Tu turno: {estado.entrada_programada}–{estado.salida_programada}. Marca aquí tu entrada y tu salida. Si olvidas la
                    salida, el sistema la cierra media hora después de tu turno, a tu hora de salida.
                </p>
                <div className="ai-monitor-barra" style={{ padding: 0 }}>
                    {estado.puede_entrada && (
                        <button type="button" className="ai-monitor-btn" disabled={enviando} onClick={() => marcar('entrada')}>
                            {enviando ? <Loader2 size={14} className="animate-spin" /> : <LogIn size={14} />} Marcar entrada
                        </button>
                    )}
                    {estado.puede_salida && (
                        <button type="button" className="ai-monitor-btn" disabled={enviando} onClick={() => marcar('salida')}>
                            {enviando ? <Loader2 size={14} className="animate-spin" /> : <LogOut size={14} />} Marcar salida
                        </button>
                    )}
                    {!estado.puede_entrada && !estado.puede_salida && estado.motivo && (
                        <span style={{ fontSize: 13, color: 'var(--ink-muted)' }}>{estado.motivo}</span>
                    )}
                    {estado.puede_salida && <span style={{ fontSize: 13, color: 'var(--success)' }}>Entrada marcada · jornada en curso</span>}
                </div>
                {error && <p style={{ marginTop: 10, fontSize: 13, color: 'var(--danger)' }}>{error}</p>}
            </div>
        </PanelVista>
    );
};

const MisEstadisticas = () => {
    const { isDirectorOperaciones } = useAuth();
    const baseTrazabilidad = isDirectorOperaciones ? '/operaciones/trazabilidad' : '/asistencia/trazabilidad';

    const [periodo, setPeriodo] = useState('mes');
    const [personalizado, setPersonalizado] = useState(false);
    const [desde, setDesde] = useState(inicioMes());
    const [hasta, setHasta] = useState(hoyIso());
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [recarga, setRecarga] = useState(0);

    const [mesRef, setMesRef] = useState(() => { const d = new Date(); return { anio: d.getFullYear(), mes: d.getMonth() }; });
    const [jornadasMes, setJornadasMes] = useState([]);
    const [calendarioMes, setCalendarioMes] = useState([]);
    const [loadingMes, setLoadingMes] = useState(true);

    const elegirPeriodo = (p) => {
        setPeriodo(p.id);
        setPersonalizado(false);
        setDesde(p.desde());
        setHasta(hoyIso());
    };

    useEffect(() => {
        (async () => {
            setLoading(true);
            setError(null);
            try {
                const { data } = await asistenciaService.getMisEstadisticas({ desde, hasta });
                setStats(data);
            } catch (err) {
                setError(err.response?.data?.message || 'No se pudieron cargar las estadísticas');
            } finally {
                setLoading(false);
            }
        })();
    }, [desde, hasta, recarga]);

    const rangoMes = useMemo(() => {
        const inicio = new Date(mesRef.anio, mesRef.mes, 1);
        const fin = new Date(mesRef.anio, mesRef.mes + 1, 0);
        return { desde: aIso(inicio), hasta: aIso(fin) };
    }, [mesRef]);

    useEffect(() => {
        (async () => {
            setLoadingMes(true);
            try {
                // El calendario (horario y novedades) no debe tumbar las jornadas si falla.
                const [jornadas, calendario] = await Promise.all([
                    asistenciaService.getMisJornadas(rangoMes),
                    asistenciaService.getMiCalendario(rangoMes).catch(() => ({ data: { dias: [] } }))
                ]);
                setJornadasMes(jornadas.data);
                setCalendarioMes(calendario.data?.dias || []);
            } catch {
                setJornadasMes([]);
                setCalendarioMes([]);
            } finally {
                setLoadingMes(false);
            }
        })();
    }, [rangoMes, recarga]);

    const mapaJornadas = useMemo(() => {
        const mapa = {};
        jornadasMes.forEach((j) => { mapa[j.fecha.slice(0, 10)] = j; });
        return mapa;
    }, [jornadasMes]);

    const mapaCalendario = useMemo(() => {
        const mapa = {};
        calendarioMes.forEach((d) => { mapa[d.fecha] = d; });
        return mapa;
    }, [calendarioMes]);

    const celdasMes = useMemo(() => {
        const primerDia = new Date(mesRef.anio, mesRef.mes, 1);
        const diasEnMes = new Date(mesRef.anio, mesRef.mes + 1, 0).getDate();
        const offset = (primerDia.getDay() + 6) % 7;
        const celdas = Array.from({ length: offset }, () => null);
        for (let d = 1; d <= diasEnMes; d++) {
            celdas.push({ dia: d, fecha: aIso(new Date(mesRef.anio, mesRef.mes, d)) });
        }
        return celdas;
    }, [mesRef]);

    const diasConDatos = useMemo(
        () => celdasMes.filter((c) => c && c.fecha <= hoyIso()).map((c) => ({ ...c, jornada: mapaJornadas[c.fecha] })),
        [celdasMes, mapaJornadas]
    );

    const maxBarra = Math.max(META_MIN, ...diasConDatos.map((c) => c.jornada?.minutos_trabajados || 0));

    const diasConTarde = stats ? Math.max(0, stats.dias_trabajados - stats.dias_puntuales) : 0;

    return (
        <div className="ai-content">
            <EncabezadoVista icono={PieChart} titulo="Mis estadísticas" subtitulo="Puntualidad y horas laboradas del periodo">
                <div className="ai-seg" role="tablist" aria-label="Periodo">
                    {PERIODOS.map((p) => (
                        <span key={p.id} role="tab" tabIndex={0} aria-selected={periodo === p.id && !personalizado}
                            className={periodo === p.id && !personalizado ? 'is-active' : ''} style={{ cursor: 'pointer' }}
                            onClick={() => elegirPeriodo(p)}
                            onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') elegirPeriodo(p); }}>
                            {p.label}
                        </span>
                    ))}
                    <span role="tab" tabIndex={0} aria-selected={personalizado} className={personalizado ? 'is-active' : ''} style={{ cursor: 'pointer' }}
                        onClick={() => setPersonalizado((v) => !v)}
                        onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') setPersonalizado((v) => !v); }}>
                        Personalizado
                    </span>
                </div>
            </EncabezadoVista>

            {personalizado && (
                <div className="ai-monitor-barra">
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Desde
                        <input type="date" className="ai-input" style={{ width: 'auto', flex: 'none' }} value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} />
                    </label>
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Hasta
                        <input type="date" className="ai-input" style={{ width: 'auto', flex: 'none' }} value={hasta} max={hoyIso()} min={desde} onChange={(e) => setHasta(e.target.value)} />
                    </label>
                </div>
            )}

            <MarcajeCasa onMarcado={() => setRecarga((n) => n + 1)} />
            <AjusteMolinete onAjustado={() => setRecarga((n) => n + 1)} />

            {loading && <CargandoVista />}

            {!loading && error && <VistaVacia error>{error}</VistaVacia>}

            {!loading && stats && (
                <>
                    <Mosaicos>
                        <Mosaico color="conectado" icono={CalendarDays} valor={stats.dias_trabajados} label="Días trabajados"
                            detalle={`${stats.ausencias} ausencia${stats.ausencias === 1 ? '' : 's'}`} />
                        <Mosaico
                            color={stats.porcentaje_puntualidad == null ? TONO.suave : stats.porcentaje_puntualidad >= 90 ? TONO.exito : stats.porcentaje_puntualidad >= 75 ? TONO.alerta : TONO.peligro}
                            icono={Clock} valor={stats.porcentaje_puntualidad != null ? `${stats.porcentaje_puntualidad}%` : '—'} label="Puntualidad" />
                        <Mosaico color={diasConTarde > 0 ? 'almuerzo' : TONO.suave} icono={AlertTriangle}
                            valor={stats.minutos_tarde_acumulados > 0 ? tardeExacto(stats.segundos_tarde_acumulados, stats.minutos_tarde_acumulados) : 0}
                            label="Tiempo tarde" detalle={`${diasConTarde} día${diasConTarde === 1 ? '' : 's'} con tardanza`} />
                        <Mosaico color={TONO.info} icono={Timer} valor={formatearDuracion(stats.minutos_trabajados_acumulados)} label="Horas trabajadas"
                            detalle={`+${formatearDuracion(stats.minutos_extra_acumulados)} extra aprobadas`} />
                    </Mosaicos>

                    <div className="ai-grid-2">
                        <PanelVista
                            icono={CalendarRange}
                            titulo={`Calendario · ${MESES_LABEL[mesRef.mes]} ${mesRef.anio}`}
                            extra={(
                                <div className="ai-row" style={{ gap: 6 }}>
                                    <button type="button" className="ai-monitor-btn" style={{ height: 30, width: 34, padding: 0, justifyContent: 'center' }} aria-label="Mes anterior" onClick={() => setMesRef((r) => { const m = r.mes - 1; return m < 0 ? { anio: r.anio - 1, mes: 11 } : { ...r, mes: m }; })}>‹</button>
                                    <button type="button" className="ai-monitor-btn" style={{ height: 30, width: 34, padding: 0, justifyContent: 'center' }} aria-label="Mes siguiente" onClick={() => setMesRef((r) => { const m = r.mes + 1; return m > 11 ? { anio: r.anio + 1, mes: 0 } : { ...r, mes: m }; })}>›</button>
                                </div>
                            )}
                        >
                            <div className="ai-panel-body">
                                <div className="ai-legend" style={{ marginBottom: 10 }}>
                                    <span><i style={{ background: 'var(--success-soft)', border: '1px solid var(--success)' }} /> Puntual</span>
                                    <span><i style={{ background: 'var(--warning-soft)', border: '1px solid var(--warning)' }} /> Tarde</span>
                                    <span><i style={{ background: 'var(--danger-soft)', border: '1px solid var(--danger)' }} /> Ausente</span>
                                    <span><i style={{ background: 'var(--cat-hogar-soft)', border: '1px solid var(--cat-hogar)' }} /> Novedad de RRHH</span>
                                    <span><i style={{ background: 'var(--primary-soft)', border: '1px solid var(--primary)' }} /> Novedad de asistencia</span>
                                    <span><i style={{ background: 'repeating-linear-gradient(135deg, #cffafe 0 5px, #ecfeff 5px 10px)', border: '1px solid #0891b2' }} /> Descanso</span>
                                </div>
                                {loadingMes ? (
                                    <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
                                        <Loader2 size={20} strokeWidth={1.75} className="animate-spin" style={{ color: 'var(--primary)' }} />
                                    </div>
                                ) : (
                                    <div className="ai-cal ai-cal--detalle">
                                        {DIAS_LABEL.map((d) => <div key={d} className="h">{d}</div>)}
                                        {celdasMes.map((c, i) => {
                                            if (!c) return <div key={`vacio-${i}`} className="d empty" />;
                                            const esHoy = c.fecha === hoyIso();
                                            const esFuturo = c.fecha > hoyIso();
                                            const j = mapaJornadas[c.fecha];
                                            const info = mapaCalendario[c.fecha];
                                            const novedad = info?.novedad_rrhh;
                                            const horario = info?.horario;
                                            const trabajo = j && j.estado !== 'pendiente' && j.estado !== 'ausente';
                                            let clase = '';
                                            let texto = null;
                                            if (esFuturo) clase = 'fut';
                                            // Una novedad de RRHH que cubre el día (incapacidad, vacaciones…) no es ausencia.
                                            else if (novedad?.cubre_dia && !trabajo) clase = 'nov';
                                            else if (j?.estado === 'ausente') { clase = 'abs'; texto = 'Ausente'; }
                                            else if (j && j.minutos_tarde > 0) { clase = 'late'; texto = `+${tardeExacto(j.segundos_tarde, j.minutos_tarde)}`; }
                                            // Sin horario no se sabe si llegó tarde (§52-§53): "Trabajó", nunca "Puntual".
                                            else if (trabajo) { clase = 'ok'; texto = !horario || horario.es_descanso ? 'Trabajó' : 'Puntual'; }
                                            else if (horario?.es_descanso) clase = 'off';

                                            const lineaHorario = textoHorario(horario);
                                            const titulo = [
                                                lineaHorario && `Horario: ${lineaHorario}${horario?.plantilla ? ` (${horario.plantilla})` : ''}`,
                                                novedad && `Novedad de RRHH: ${novedad.tipo} (${novedad.desde}${novedad.hasta !== novedad.desde ? ` al ${novedad.hasta}` : ''})`,
                                                ...(info?.novedades_asistencia || []).map((n) => `${TIPO_NOVEDAD_ASISTENCIA[n.tipo] || n.tipo} ${n.estado}${n.es_descanso ? '' : n.hora_entrada ? `: ${n.hora_entrada}–${n.hora_salida}` : ''}`)
                                            ].filter(Boolean).join('\n');

                                            const contenido = (
                                                <>
                                                    <span className="cab">{c.dia}{texto && <small>{texto}</small>}</span>
                                                    {lineaHorario && (horario.es_descanso
                                                        ? <span className="tag desc">{lineaHorario}</span>
                                                        : <span className="hor">{lineaHorario}</span>)}
                                                    {!horario && !novedad && !esFuturo && <span className="hor">Sin horario</span>}
                                                    {novedad && <span className="tag rrhh">{novedad.tipo}</span>}
                                                    {(info?.novedades_asistencia || []).map((n, k) => (
                                                        <span key={k} className={`tag asis ${n.estado === 'pendiente' ? 'pend' : ''}`}>
                                                            {TIPO_NOVEDAD_ASISTENCIA[n.tipo] || n.tipo}{n.estado === 'pendiente' ? ' · pend.' : ''}
                                                        </span>
                                                    ))}
                                                </>
                                            );
                                            return esFuturo || !j ? (
                                                <div key={c.fecha} className={`d ${clase} ${esHoy ? 'today' : ''}`} title={titulo || undefined}>{contenido}</div>
                                            ) : (
                                                <Link key={c.fecha} to={`${baseTrazabilidad}?fecha=${c.fecha}`} className={`d ${clase} ${esHoy ? 'today' : ''}`} title={titulo || undefined} style={{ textDecoration: 'none', cursor: 'pointer' }}>
                                                    {contenido}
                                                </Link>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        </PanelVista>

                        <PanelVista icono={BarChart3} titulo="Horas por día">
                            <div className="ai-panel-body">
                                {loadingMes ? (
                                    <div style={{ display: 'flex', justifyContent: 'center', padding: 24 }}>
                                        <Loader2 size={20} strokeWidth={1.75} className="animate-spin" style={{ color: 'var(--primary)' }} />
                                    </div>
                                ) : diasConDatos.every((c) => !c.jornada) ? (
                                    <div className="ai-empty">
                                        <BarChart3 size={40} strokeWidth={1.5} style={{ color: 'var(--ink-subtle)' }} />
                                        <p>Sin jornadas registradas este mes.</p>
                                    </div>
                                ) : (
                                    <>
                                        <div className="ai-bars">
                                            <div className="target" style={{ bottom: `${(META_MIN / maxBarra) * 100}%` }}>
                                                <span>Meta 8 h</span>
                                            </div>
                                            {diasConDatos.map((c) => {
                                                const min = c.jornada?.minutos_trabajados || 0;
                                                return (
                                                    <div key={c.fecha} className={`b ${min > UMBRAL_NAVY_MIN ? 'over' : ''}`}>
                                                        {min > 0 && <span style={{ fontSize: 10 }}>{formatearDuracion(min)}</span>}
                                                        <i style={{ height: `${Math.max(2, (min / maxBarra) * 100)}%` }} />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                        <div className="ai-bars-x">
                                            {diasConDatos.map((c) => <span key={c.fecha}>{c.dia}</span>)}
                                        </div>
                                        <div className="ai-legend" style={{ marginTop: 10 }}>
                                            <span><i style={{ background: 'var(--primary)' }} /> Horas trabajadas</span>
                                            <span><i style={{ background: 'var(--brand-navy)' }} /> Más de 8.5 h</span>
                                        </div>
                                    </>
                                )}
                            </div>
                        </PanelVista>
                    </div>
                </>
            )}
        </div>
    );
};

export default MisEstadisticas;
