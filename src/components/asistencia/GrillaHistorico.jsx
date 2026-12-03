import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, CalendarDays } from 'lucide-react';
import { nombrePropio } from '../../utils/formatoRRHH';
import { tardeExacto } from '../../utils/llegadaAsistencia';
import { textoNovedadAprobada } from '../../utils/novedadesAsistencia';
import { semanasDelMes, CATEGORIAS_DIA, estadisticaDias, diasDeSemana } from '../../utils/historicoSemanas';
import { estadoVisual, textoQueCabe, resumenSemanaCerrada, ANCHO_ESTRECHO } from '../../utils/historicoVisual';

const ANCHO_NOMBRE = 210;
const ANCHO_CERRADA = 66;
const ANCHO_RESUMEN = 56;
const DIA_MINIMO = 38;
const LETRAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// La semana de hoy si hoy es de este mes; en un mes que ya pasó, ninguna (se abren todas).
const semanaDeHoy = (semanas, hoy) => semanas.find((s) => s.enMes.includes(hoy)) || null;
const indiceDia = (f) => (new Date(`${f}T00:00:00Z`).getUTCDay() + 6) % 7;
const fechaLarga = (f) => `${DIAS_LARGOS[indiceDia(f)]} ${Number(f.slice(8))} de ${MESES[Number(f.slice(5, 7)) - 1]}`;
const rangoSemana = (s) => `${Number(s.lunes.slice(8))}–${Number(s.domingo.slice(8))}`;

// "Laura Gómez · jueves 26 de noviembre · Llegó tarde · +5 min 54 s · Cambio de turno #4 aprobado · turno 07:00–16:00"
function tituloDia(e, fecha, celda, visual, extra) {
    const partes = [nombrePropio(e.nombre), fechaLarga(fecha), visual.label];
    if (celda?.minutos_tarde > 0) partes.push(`+${tardeExacto(celda.segundos_tarde, celda.minutos_tarde)}`);
    if (celda?.novedad && celda.estado !== 'novedad') partes.push(`Novedad RRHH: ${celda.novedad.tipo}`);
    if (celda?.novedad_asistencia) partes.push(textoNovedadAprobada(celda.novedad_asistencia));
    return partes.join(' · ') + (extra || '') + ' · clic para ver la trazabilidad';
}

// Leyenda: los estados frecuentes en el encabezado y el resto en "Leyenda".
const FRECUENTES = [
    { estilo: 'puntual', texto: 'Puntual' }, { estilo: 'tarde', texto: 'Tarde' }, { estilo: 'ausente', texto: 'Ausente' },
    { estilo: 'novedad', texto: 'Incapacidad' }, { estilo: 'descanso', texto: 'Descanso' }, { estilo: 'libre', texto: 'Libre' },
    { estilo: 'cambio', texto: 'Cambio de turno' }
];
const TODOS = [
    { estilo: 'puntual', texto: 'Puntual', label: 'Llegó a tiempo (sin tolerancia)' },
    { estilo: 'tarde', texto: 'Tarde', label: 'Llegó tarde; el retraso exacto en el detalle' },
    { estilo: 'ausente', texto: 'Ausente', label: 'Tenía turno y no vino' },
    { estilo: 'novedad', texto: 'Incap. / Vac.', label: 'Novedad de RRHH (incapacidad, vacaciones, licencia, suspensión); no es ausencia' },
    { estilo: 'descanso', texto: 'Descanso', label: 'Descanso de su malla' },
    { estilo: 'libre', texto: 'Libre', label: 'Libre aprobado (novedad de asistencia)' },
    { estilo: 'cambio', texto: 'Cambio', label: 'Cambio de turno aprobado para un día que viene' },
    { estilo: 'puntual', conCambio: true, texto: 'Puntual ⇄', label: 'Trabajado con un cambio de turno aprobado' },
    { estilo: 'turno', texto: 'En turno', label: 'Hoy, trabajando; la barra dice cómo llegó (verde o ámbar, "▲" si tarde)' },
    { estilo: 'pendiente', texto: 'Sin cerrar', label: 'Jornada sin cerrar' },
    { estilo: 'vacio', texto: '—', label: 'Sin jornada' }
];

const Leyenda = () => {
    const [abierta, setAbierta] = useState(false);
    const ref = useRef(null);
    useEffect(() => {
        if (!abierta) return undefined;
        const fuera = (ev) => { if (ref.current && !ref.current.contains(ev.target)) setAbierta(false); };
        const escape = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); setAbierta(false); } };
        document.addEventListener('mousedown', fuera);
        window.addEventListener('keydown', escape, true);
        return () => { document.removeEventListener('mousedown', fuera); window.removeEventListener('keydown', escape, true); };
    }, [abierta]);
    return (
        <div className="hist-leyenda" ref={ref} aria-label="Colores del calendario">
            {FRECUENTES.map((l) => <span key={l.estilo} className={`hist-est hist-est--${l.estilo}`}>{l.texto}</span>)}
            <span style={{ fontSize: 12, color: 'var(--hist-text-muted)' }}>— Sin jornada</span>
            <button type="button" className="hist-leyenda-mas" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)}>Leyenda</button>
            {abierta && (
                <div className="hist-leyenda-pop" role="dialog" aria-label="Leyenda completa">
                    {TODOS.map((l) => (
                        <React.Fragment key={l.texto}>
                            <span className={`hist-est hist-est--${l.estilo}${l.conCambio ? ' hist-est--con-cambio' : ''}`}>{l.texto}</span>
                            <span>{l.label}</span>
                        </React.Fragment>
                    ))}
                    <span className="hist-est hist-est--ausente" style={{ height: 34 }}><span>2 aus.</span><span>1 tarde</span></span>
                    <span>Semana cerrada: el color de lo más grave (ausente, tarde, novedad, puntual, descanso). Clic para abrirla</span>
                </div>
            )}
        </div>
    );
};

/**
 * Grilla día × persona del histórico de asistencia (asistencia.md §105.1 y §106, kit de diseño), la misma para jefes,
 * directores y coordinadores (EquipoMensual) y para financiera y Workforce (AsistenciaMensual):
 * - cuadros llenos con texto (completo si cabe, abreviado si no), líneas en filas y columnas y una gruesa por semana;
 * - la semana de hoy abierta (y centrada) y las demás cerradas en una columna con su resumen; en un mes ya cerrado,
 *   todas abiertas;
 * - el personal agrupado (por centro de costo o cargo) con grupos desplegables; encabezados, grupo y nombres fijos;
 * - columnas finales Punt. % y Aus. del mes hasta hoy.
 * `grupos` = [{ nombre, empleados }] (nombre null = sin encabezado). `hrefDia(e, fecha)` = su trazabilidad,
 * `subtitulo(e)` = la línea bajo el nombre, `tituloExtra(e, fecha)` = texto que se suma al del día (p. ej. el turno),
 * `onNombre(e, boton)` = clic en el nombre (su estadística; el botón recibe el foco al cerrarla).
 * `pedido` = { periodo, lunes, t }: abrir esa semana y llevar la vista hasta ella (clic en el mapa de calor).
 */
const GrillaHistorico = ({ periodo, hoy, grupos, hrefDia, subtitulo, tituloExtra, onNombre, etiquetaGrupo = (n) => n, titulo = 'Calendario del mes', pedido }) => {
    const semanas = useMemo(() => semanasDelMes(periodo), [periodo]);
    const actual = semanaDeHoy(semanas, hoy);
    const todasAbiertas = useMemo(() => new Set(semanas.map((s) => s.lunes)), [semanas]);
    const soloActual = useMemo(() => new Set(actual ? [actual.lunes] : semanas.map((s) => s.lunes)), [actual, semanas]);
    // Por mes: al cambiar de mes vuelve a "solo la actual".
    const [abiertasPorMes, setAbiertasPorMes] = useState({});
    const abiertas = abiertasPorMes[periodo] || soloActual;
    const fijarAbiertas = (conjunto) => setAbiertasPorMes((prev) => ({ ...prev, [periodo]: conjunto }));
    const alternarSemana = (lunes) => {
        const siguiente = new Set(abiertas);
        if (siguiente.has(lunes)) siguiente.delete(lunes); else siguiente.add(lunes);
        fijarAbiertas(siguiente);
    };
    const [cerrados, setCerrados] = useState(() => new Set());
    const alternarGrupo = (nombre) => setCerrados((prev) => {
        const siguiente = new Set(prev);
        if (siguiente.has(nombre)) siguiente.delete(nombre); else siguiente.add(nombre);
        return siguiente;
    });

    // Ancho de cada columna de día según lo que hay: decide texto completo o abreviado (nunca menos de 38 px).
    const scrollRef = useRef(null);
    const [anchoVisible, setAnchoVisible] = useState(1200);
    useLayoutEffect(() => {
        const el = scrollRef.current;
        if (!el) return undefined;
        const medir = () => setAnchoVisible(el.clientWidth);
        medir();
        const obs = new ResizeObserver(medir);
        obs.observe(el);
        return () => obs.disconnect();
    }, []);
    const diasAbiertos = semanas.reduce((a, s) => a + (abiertas.has(s.lunes) ? s.enMes.length : 0), 0);
    const cerradas = semanas.filter((s) => !abiertas.has(s.lunes)).length;
    // Bordes: 1 px por columna, 3 px por semana y por el bloque de resumen, y un margen por redondeos.
    const bordes = (diasAbiertos + cerradas + 3) * 1 + (semanas.length + 1) * 3 + 12;
    const anchoDia = diasAbiertos > 0
        ? Math.max(DIA_MINIMO, Math.floor((anchoVisible - ANCHO_NOMBRE - cerradas * ANCHO_CERRADA - 2 * ANCHO_RESUMEN - bordes) / diasAbiertos))
        : DIA_MINIMO;

    // Foco en la semana actual: al abrir el mes, se desplaza para que quede visible y centrada.
    const thSemana = useRef({});
    // Pedido de fuera (clic en el mapa de calor, §106.1): abre esa semana y lleva la vista hasta ella en la grilla.
    const panelRef = useRef(null);
    useEffect(() => {
        if (!pedido || pedido.periodo !== periodo) return undefined;
        setAbiertasPorMes((prev) => {
            const siguiente = new Set(prev[periodo] || soloActual);
            siguiente.add(pedido.lunes);
            return { ...prev, [periodo]: siguiente };
        });
        const t = setTimeout(() => {
            panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            const el = scrollRef.current;
            const th = thSemana.current[pedido.lunes];
            if (el && th) el.scrollLeft = Math.max(0, th.offsetLeft - ANCHO_NOMBRE - 16);
        }, 60);
        return () => clearTimeout(t);
    }, [pedido, periodo, soloActual]);
    const lunesActual = actual?.lunes;
    useEffect(() => {
        const el = scrollRef.current;
        const th = lunesActual ? thSemana.current[lunesActual] : null;
        if (!el || !th) return;
        const visible = el.clientWidth - ANCHO_NOMBRE;
        el.scrollLeft = Math.max(0, th.offsetLeft - ANCHO_NOMBRE - (visible - th.offsetWidth) / 2);
    }, [periodo, lunesActual]);

    const columnas = 1 + semanas.reduce((a, s) => a + (abiertas.has(s.lunes) ? s.enMes.length : 1), 0) + 2;
    const conGrupos = grupos.some((g) => g.nombre);

    return (
        <section className="hist-panel" aria-label={titulo} ref={panelRef} style={{ scrollMarginTop: 12 }}>
            <div className="hist-panel-head">
                <h3 className="hist-panel-title"><CalendarDays size={17} strokeWidth={2} aria-hidden="true" /> {titulo}</h3>
                <Leyenda />
            </div>
            <div className="hist-panel-head" style={{ paddingTop: 8, paddingBottom: 8, gap: 8, fontSize: 12.5 }}>
                <span style={{ color: 'var(--hist-text-muted)' }}>Semanas</span>
                <button type="button" className="hist-btn" onClick={() => fijarAbiertas(todasAbiertas)} disabled={abiertas.size === semanas.length}>Ver todas</button>
                {actual && <button type="button" className="hist-btn" onClick={() => fijarAbiertas(soloActual)} disabled={abiertas.size === 1 && abiertas.has(actual.lunes)}>Solo la actual</button>}
                {conGrupos && (
                    <>
                        <span style={{ color: 'var(--hist-text-muted)', marginLeft: 10 }}>Grupos</span>
                        <button type="button" className="hist-btn" onClick={() => setCerrados(new Set())} disabled={cerrados.size === 0}>Desplegar todos</button>
                        <button type="button" className="hist-btn" onClick={() => setCerrados(new Set(grupos.map((g) => g.nombre)))} disabled={cerrados.size === grupos.length}>Contraer todos</button>
                    </>
                )}
                <span style={{ marginLeft: 'auto', color: 'var(--hist-text-muted)' }}>Clic en una semana la abre o la cierra · en un nombre, su estadística · en un día, su trazabilidad</span>
            </div>

            <div className="hist-scroll" ref={scrollRef}>
                <table className="hist-tabla">
                    <thead>
                        <tr className="hist-fila-semanas">
                            <th rowSpan={2} className="hist-col-nombre" style={{ width: ANCHO_NOMBRE }}>Empleado</th>
                            {semanas.map((s) => {
                                const abierta = abiertas.has(s.lunes);
                                const esActual = actual?.lunes === s.lunes;
                                const etiqueta = `Semana ${s.numero}: ${s.etiqueta}${esActual ? ' (esta semana)' : ''}`;
                                return (
                                    <th key={s.lunes} ref={(el) => { thSemana.current[s.lunes] = el; }}
                                        colSpan={abierta ? s.enMes.length : 1} rowSpan={abierta ? 1 : 2}
                                        className="hist-linea-semana" style={abierta ? undefined : { width: ANCHO_CERRADA, minWidth: ANCHO_CERRADA }}>
                                        <button type="button" className="hist-sem-btn" onClick={() => alternarSemana(s.lunes)} aria-expanded={abierta}
                                            title={`${etiqueta} · clic para ${abierta ? 'cerrarla' : 'abrirla'}`} aria-label={`${etiqueta}, ${abierta ? 'abierta' : 'cerrada'}`}
                                            style={abierta ? undefined : { flexDirection: 'column', gap: 0 }}>
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                                {abierta ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
                                                S{s.numero}{abierta && s.enMes.length >= 2 ? ` · ${rangoSemana(s)}` : ''}
                                            </span>
                                            {!abierta && <span style={{ fontWeight: 500, fontSize: 10.5, color: 'var(--hist-text-muted)' }}>{rangoSemana(s)}</span>}
                                        </button>
                                    </th>
                                );
                            })}
                            <th rowSpan={2} className="hist-resumen hist-linea-semana" title="Puntualidad del mes hasta hoy: días puntuales / días trabajados">Punt.<br />%</th>
                            <th rowSpan={2} className="hist-resumen" title="Ausencias del mes hasta hoy">Aus.</th>
                        </tr>
                        <tr className="hist-fila-dias">
                            {semanas.filter((s) => abiertas.has(s.lunes)).flatMap((s) => s.enMes.map((f, i) => {
                                const d = indiceDia(f);
                                const clase = [i === 0 ? 'hist-linea-semana' : '', d >= 5 ? 'hist-finde' : '', f === hoy ? 'hist-hoy' : ''].filter(Boolean).join(' ');
                                return (
                                    <th key={f} className={clase} style={{ minWidth: anchoDia, width: anchoDia }} title={f === hoy ? `Hoy, ${fechaLarga(f)}` : fechaLarga(f)}>
                                        <span className="hist-dia-letra">{LETRAS[d]}</span>
                                        <span className="hist-dia-num">{Number(f.slice(8))}</span>
                                    </th>
                                );
                            }))}
                        </tr>
                    </thead>
                    <tbody>
                        {grupos.map((g) => {
                            const cerrado = g.nombre && cerrados.has(g.nombre);
                            return (
                                <React.Fragment key={g.nombre || 'todos'}>
                                    {g.nombre && (
                                        <tr className="hist-grupo">
                                            <td colSpan={columnas}>
                                                <button type="button" className="hist-grupo-btn" onClick={() => alternarGrupo(g.nombre)} aria-expanded={!cerrado}
                                                    title={cerrado ? 'Desplegar' : 'Contraer'}>
                                                    {cerrado ? <ChevronRight size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                                                    <span>{etiquetaGrupo(g.nombre)}</span>
                                                    <span className="hist-grupo-n">· {g.empleados.length} {g.empleados.length === 1 ? 'persona' : 'personas'}</span>
                                                </button>
                                            </td>
                                        </tr>
                                    )}
                                    {!cerrado && g.empleados.map((e) => (
                                        <FilaPersona key={e.users_company_id} e={e} semanas={semanas} abiertas={abiertas} hoy={hoy} anchoDia={anchoDia}
                                            sub={subtitulo?.(e)} hrefDia={hrefDia} tituloExtra={tituloExtra}
                                            onNombre={onNombre} alternarSemana={alternarSemana} />
                                    ))}
                                </React.Fragment>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    );
};

const FilaPersona = ({ e, semanas, abiertas, hoy, anchoDia, sub, hrefDia, tituloExtra, onNombre, alternarSemana }) => {
    const mapa = Object.fromEntries((e.dias || []).map((d) => [d.fecha, d]));
    const mes = estadisticaDias(e.dias || [], hoy);
    return (
        <tr className="hist-fila">
            <td className="hist-col-nombre">
                <button type="button" className="hist-nombre-btn" onClick={(ev) => onNombre(e, ev.currentTarget)}
                    title={`${nombrePropio(e.nombre)} · clic para ver su estadística`}>
                    <div className="hist-nombre">{nombrePropio(e.nombre)}</div>
                    {sub && <div className="hist-sub">{sub}</div>}
                </button>
            </td>
            {semanas.map((s) => {
                if (!abiertas.has(s.lunes)) {
                    // Semana cerrada: un cuadro con lo más grave de la semana (completa, aunque cruce de mes).
                    const futura = s.lunes > hoy;
                    const r = resumenSemanaCerrada(diasDeSemana(e, s), hoy, futura);
                    const desglose = futura
                        ? (r.est.programados ? `${r.est.programados} día${r.est.programados === 1 ? '' : 's'} con novedad aprobada` : 'todavía no llega')
                        : (CATEGORIAS_DIA.filter((c) => r.est[c.id] > 0).map((c) => `${r.est[c.id]} ${c.label.toLowerCase()}`).join(', ') || 'sin días registrados');
                    const texto = `${nombrePropio(e.nombre)} · semana ${s.numero} (${s.etiqueta}): ${desglose} · clic para abrirla`;
                    return (
                        <td key={s.lunes} className="hist-celda hist-celda--cerrada hist-linea-semana">
                            <button type="button" className={`hist-est hist-est--${r.estilo}`} style={{ width: '100%', height: 34 }}
                                onClick={() => alternarSemana(s.lunes)} title={texto} aria-label={texto}>
                                {r.lineas.map((l) => <span key={l}>{l}</span>)}
                            </button>
                        </td>
                    );
                }
                return s.enMes.map((f, i) => {
                    const celda = mapa[f];
                    const visual = estadoVisual(celda);
                    const texto = tituloDia(e, f, celda, visual, tituloExtra ? tituloExtra(e, f) : '');
                    const clases = ['hist-est', `hist-est--${visual.estilo}`, visual.conCambio ? 'hist-est--con-cambio' : '',
                        visual.estilo === 'turno' && visual.tarde ? 'hist-est--turno-tarde' : ''].filter(Boolean).join(' ');
                    return (
                        <td key={f} className={`hist-celda${i === 0 ? ' hist-linea-semana' : ''}${f === hoy ? ' hist-celda--hoy' : ''}${anchoDia - 4 < ANCHO_ESTRECHO ? ' hist-celda--estrecha' : ''}`}>
                            <Link to={hrefDia(e, f)} className={clases} title={texto} aria-label={texto}>
                                {textoQueCabe(visual, anchoDia - 4)}
                            </Link>
                        </td>
                    );
                });
            })}
            <td className={`hist-resumen hist-linea-semana${mes.puntualidad == null ? ' hist-resumen--cero' : ''}`}>{mes.puntualidad != null ? `${mes.puntualidad} %` : '—'}</td>
            <td className={`hist-resumen${mes.ausente > 0 ? ' hist-resumen--alerta' : ' hist-resumen--cero'}`}>{mes.ausente}</td>
        </tr>
    );
};

export default GrillaHistorico;
