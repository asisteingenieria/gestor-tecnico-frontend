import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, CalendarDays } from 'lucide-react';
import { nombrePropio } from '../../utils/formatoRRHH';
import ChipInhabilitado from './ChipInhabilitado';
import { tardeExacto } from '../../utils/llegadaAsistencia';
import { textoNovedadAprobada } from '../../utils/novedadesAsistencia';
import { semanasDelMes, CATEGORIAS_DIA, estadisticaDias, diasDeSemana } from '../../utils/historicoSemanas';
import { estadoVisual, lineasDia, resumenSemanaCerrada, iniciales, ANCHO_ESTRECHO, ANCHO_DOS_LINEAS, coincideResaltado, RESALTADOS } from '../../utils/historicoVisual';

const ANCHO_NOMBRE = 240;
// En la vista compacta (mes cerrado) la columna de nombres se angosta para que quepan los 30 días.
const ANCHO_NOMBRE_COMPACTA = 200;
const ANCHO_CERRADA = 60;
const ANCHO_RESUMEN = 56;
const DIA_MINIMO = 36;
// Margen interior de la grilla (14 px a cada lado) y de cada pastilla (4 px por lado; 2 en la vista compacta).
const MARGEN_GRILLA = 28;
const LETRAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// La semana de hoy si hoy es de este mes; en un mes que ya pasó, ninguna (se abren todas).
const semanaDeHoy = (semanas, hoy) => semanas.find((s) => s.enMes.includes(hoy)) || null;
const indiceDia = (f) => (new Date(`${f}T00:00:00Z`).getUTCDay() + 6) % 7;
const fechaLarga = (f) => `${DIAS_LARGOS[indiceDia(f)]} ${Number(f.slice(8))} de ${MESES[Number(f.slice(5, 7)) - 1]}`;
const rangoSemana = (s) => `${Number(s.lunes.slice(8))}–${Number(s.domingo.slice(8))}`;
const fechaCorta = (f) => `${Number(f.slice(8))} ${MESES_CORTOS[Number(f.slice(5, 7)) - 1]}`;
const rangoLargo = (s) => `${fechaCorta(s.lunes)} – ${fechaCorta(s.domingo)}`;

// "Laura Gómez · jueves 26 de noviembre · Llegó tarde · +5 min 54 s · Cambio de turno #4 aprobado · turno 07:00–16:00"
function tituloDia(e, fecha, celda, visual, extra) {
    const partes = [nombrePropio(e.nombre), fechaLarga(fecha), visual.label];
    if (celda?.minutos_tarde > 0) partes.push(`+${tardeExacto(celda.segundos_tarde, celda.minutos_tarde)}`);
    if (celda?.hora_entrada) partes.push(`entró ${celda.hora_entrada}`);
    // Paso por el molinete (financiera y Workforce, backend §137): al agente que llegó a la sede antes de conectarse a AsisLock.
    if (celda?.hora_molinete && celda.hora_molinete !== celda.hora_entrada) partes.push(`molinete ${celda.hora_molinete}`);
    if (celda?.novedad && celda.estado !== 'novedad') partes.push(`Novedad RRHH: ${celda.novedad.tipo}`);
    if (celda?.novedad_asistencia) partes.push(textoNovedadAprobada(celda.novedad_asistencia));
    return partes.join(' · ') + (extra || '') + ' · clic para ver la trazabilidad';
}

// Leyenda en el encabezado azul (kit final, §109): cuadrito de color y texto; el detalle completo en "Más".
const FRECUENTES = [
    { punto: 'puntual', texto: 'Puntual' }, { punto: 'tarde', texto: 'Llegó tarde' }, { punto: 'ausente', texto: 'Ausente' },
    { punto: 'novedad', texto: 'Novedad RRHH' }, { punto: 'descanso', texto: 'Descanso' }, { punto: 'libre', texto: 'Libre' },
    { punto: 'turno', texto: 'En turno' }, { punto: 'cambio', texto: 'Cambio de turno' }
];
const TODOS = [
    { estilo: 'puntual', texto: 'Puntual', label: 'Llegó a tiempo (sin tolerancia); abajo, la hora de entrada' },
    { estilo: 'tarde', texto: 'Tarde', label: 'Llegó tarde; el retraso exacto y la hora de entrada' },
    { estilo: 'ausente', texto: 'Ausente', label: 'Tenía turno y no vino' },
    { estilo: 'novedad', texto: 'Incapacidad', label: 'Novedad de RRHH (incapacidad, vacaciones, licencia, suspensión); no es ausencia' },
    { estilo: 'descanso', texto: 'Descanso', label: 'Descanso de su malla' },
    { estilo: 'libre', texto: 'Libre', label: 'Libre aprobado (novedad de asistencia)' },
    { estilo: 'cambio', texto: 'Cambio', label: 'Cambio de turno aprobado para un día que viene, con su horario' },
    { estilo: 'puntual', conCambio: true, texto: 'Puntual', label: 'Trabajado con un cambio de turno aprobado (borde azul)' },
    { estilo: 'turno', texto: 'En turno', label: 'Hoy, trabajando; la barra dice cómo llegó (verde o ámbar, "▲" si tarde)' },
    { estilo: 'pendiente', texto: 'Sin cerrar', label: 'Jornada sin cerrar' },
    { estilo: 'ingreso', texto: 'No vinc.', label: 'Antes de su fecha de ingreso: todavía no trabajaba aquí' },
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
            {FRECUENTES.map((l) => <span key={l.punto} className="hist-leyenda-item"><i className={`hist-punto hist-punto--${l.punto}`} aria-hidden="true" />{l.texto}</span>)}
            <button type="button" className="hist-leyenda-mas" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)}>Más</button>
            {abierta && (
                <div className="hist-leyenda-pop" role="dialog" aria-label="Leyenda completa">
                    {TODOS.map((l) => (
                        <React.Fragment key={l.label}>
                            <span className={`hist-est hist-est--${l.estilo}${l.conCambio ? ' hist-est--con-cambio' : ''}`}>{l.texto}</span>
                            <span>{l.label}</span>
                        </React.Fragment>
                    ))}
                    <span className="hist-est hist-est--ausente" style={{ height: 36 }}><span>2 aus.</span><span>1 tarde</span></span>
                    <span>Semana cerrada: el color de lo más grave (ausente, tarde, novedad, puntual, descanso). Clic para abrirla</span>
                </div>
            )}
        </div>
    );
};

/**
 * Grilla día × persona del histórico de asistencia (asistencia.md §105.1, §106 y §109, kit final), la misma para jefes,
 * directores y coordinadores (EquipoMensual) y para financiera y Workforce (AsistenciaMensual):
 * - pastillas sin borde con texto: dos líneas (estado y hora de entrada) desde 110 px, el estado completo desde 64 y
 *   abreviado debajo; sin cuadrícula: solo una línea por fila, la columna de hoy y bandas por semana en el mes cerrado;
 * - la semana de hoy abierta (y centrada) y las demás cerradas en una columna con su resumen; en un mes ya cerrado,
 *   todas abiertas;
 * - el personal agrupado (por centro de costo o cargo) con grupos desplegables; encabezados, grupo y nombres fijos;
 * - columnas finales Punt. % y Aus. del mes hasta hoy.
 * `grupos` = [{ nombre, empleados }] (nombre null = sin encabezado). `hrefDia(e, fecha)` = su trazabilidad,
 * `subtitulo(e)` = la línea bajo el nombre, `tituloExtra(e, fecha)` = texto que se suma al del día (p. ej. el turno),
 * `onNombre(e, boton)` = clic en el nombre (su estadística; el botón recibe el foco al cerrarla).
 * `pedido` = { periodo, lunes, t }: abrir esa semana y llevar la vista hasta ella (clic en el mapa de calor).
 * `resaltar` = id del KPI pulsado (puntual, tarde, ausente…, §140): esos días quedan resaltados y el resto atenuado,
 * también en las semanas cerradas; `onResaltar(null)` lo quita desde la barra.
 */
const GrillaHistorico = ({ periodo, hoy, grupos, hrefDia, subtitulo, tituloExtra, onNombre, etiquetaGrupo = (n) => n, titulo = 'Calendario del mes', pedido, resaltar = null, onResaltar }) => {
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

    // Ancho de cada columna de día según lo que hay: decide dos líneas, texto completo o abreviado (nunca menos de 36 px).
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
    const diaCon = (nombre) => (diasAbiertos > 0
        ? Math.max(DIA_MINIMO, Math.floor((anchoVisible - MARGEN_GRILLA - nombre - cerradas * ANCHO_CERRADA - 2 * ANCHO_RESUMEN - 8) / diasAbiertos))
        : DIA_MINIMO);
    // Vista compacta (mes cerrado o varias semanas abiertas): pastillas de 30 px, filas de 48 y letra sobre el número.
    const compacta = diaCon(ANCHO_NOMBRE) - 8 < ANCHO_DOS_LINEAS;
    const anchoNombre = compacta ? ANCHO_NOMBRE_COMPACTA : ANCHO_NOMBRE;
    const anchoDia = diaCon(anchoNombre);
    const anchoPastilla = anchoDia - (compacta ? 4 : 8);
    // Bandas alternas por semana (S2, S4, S6) cuando hay varias semanas abiertas.
    const conBandas = compacta && abiertas.size > 1;
    const banda = (s) => (conBandas && s.numero % 2 === 0 ? ' hist-banda' : '');

    // Foco en la semana actual: al abrir el mes, se desplaza para que quede visible y centrada.
    const thSemana = useRef({});
    const anchoNombreRef = useRef(anchoNombre);
    anchoNombreRef.current = anchoNombre;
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
            if (el && th) el.scrollLeft = Math.max(0, th.offsetLeft - anchoNombreRef.current - 16);
        }, 60);
        return () => clearTimeout(t);
    }, [pedido, periodo, soloActual]);
    const lunesActual = actual?.lunes;
    useEffect(() => {
        const el = scrollRef.current;
        const th = lunesActual ? thSemana.current[lunesActual] : null;
        if (!el || !th) return;
        const visible = el.clientWidth - anchoNombreRef.current;
        el.scrollLeft = Math.max(0, th.offsetLeft - anchoNombreRef.current - (visible - th.offsetWidth) / 2);
    }, [periodo, lunesActual]);

    const columnas = 1 + semanas.reduce((a, s) => a + (abiertas.has(s.lunes) ? s.enMes.length : 1), 0) + 2;
    const conGrupos = grupos.some((g) => g.nombre);
    // Cuántos días resaltados hay en toda la vista (las personas filtradas, hasta hoy).
    const totalResaltados = useMemo(() => (resaltar
        ? grupos.reduce((a, g) => a + g.empleados.reduce((b, e) => b + (e.dias || []).filter((d) => d.fecha <= hoy && coincideResaltado(d, resaltar)).length, 0), 0)
        : 0), [grupos, resaltar, hoy]);

    return (
        <section className="hist-panel" aria-label={titulo} ref={panelRef} style={{ scrollMarginTop: 12 }}>
            <div className="hist-panel-head">
                <h3 className="hist-panel-title"><CalendarDays size={16} strokeWidth={2} aria-hidden="true" /> {titulo}</h3>
                <Leyenda />
            </div>
            <div className="hist-barra">
                <span>Semanas:</span>
                <button type="button" className="hist-btn" onClick={() => fijarAbiertas(todasAbiertas)} disabled={abiertas.size === semanas.length}>Ver todas</button>
                {actual && <button type="button" className="hist-btn" onClick={() => fijarAbiertas(soloActual)} disabled={abiertas.size === 1 && abiertas.has(actual.lunes)}>Solo la actual</button>}
                {conGrupos && (
                    <>
                        <span style={{ marginLeft: 8 }}>Grupos:</span>
                        <button type="button" className="hist-btn" onClick={() => setCerrados(new Set())} disabled={cerrados.size === 0}>Desplegar todos</button>
                        <button type="button" className="hist-btn" onClick={() => setCerrados(new Set(grupos.map((g) => g.nombre)))} disabled={cerrados.size === grupos.length}>Contraer todos</button>
                    </>
                )}
                {resaltar && (
                    <span className="hist-resaltado-chip" role="status">
                        Resaltando: {RESALTADOS[resaltar]} · {totalResaltados.toLocaleString('es-CO')} {totalResaltados === 1 ? 'día' : 'días'}
                        {onResaltar && <button type="button" onClick={() => onResaltar(null)} aria-label="Quitar el resaltado">✕ Quitar</button>}
                    </span>
                )}
                <span style={{ marginLeft: 'auto' }}>Clic en un KPI para resaltar sus días · en una semana para abrirla o cerrarla · en un nombre, su estadística · en un día, su trazabilidad</span>
            </div>

            <div className="hist-scroll" ref={scrollRef}>
                <table className={`hist-tabla${compacta ? ' hist-compacta' : ''}${resaltar ? ' hist-resaltando' : ''}`}>
                    <thead>
                        <tr className="hist-fila-semanas">
                            <th rowSpan={2} className="hist-col-nombre" style={{ width: anchoNombre, minWidth: anchoNombre, maxWidth: anchoNombre }}>Empleado</th>
                            {semanas.map((s) => {
                                const abierta = abiertas.has(s.lunes);
                                const esActual = actual?.lunes === s.lunes;
                                const etiqueta = `Semana ${s.numero}: ${s.etiqueta}${esActual ? ' (esta semana)' : ''}`;
                                // Semana ancha: "Semana 1 · actual · 30 nov – 6 dic"; compacta: "S2 · 2–8"; cerrada: "S2" y el rango debajo.
                                const texto = !abierta ? `S${s.numero}`
                                    : compacta ? `S${s.numero}${s.enMes.length >= 3 ? ` · ${rangoSemana(s)}` : ''}`
                                        : `Semana ${s.numero}${esActual ? ' · actual' : ''} · ${rangoLargo(s)}`;
                                return (
                                    <th key={s.lunes} ref={(el) => { thSemana.current[s.lunes] = el; }}
                                        colSpan={abierta ? s.enMes.length : 1} rowSpan={abierta ? 1 : 2}
                                        className={banda(s).trim() || undefined} style={abierta ? undefined : { width: ANCHO_CERRADA, minWidth: ANCHO_CERRADA }}>
                                        <button type="button" className="hist-sem-btn" onClick={() => alternarSemana(s.lunes)} aria-expanded={abierta}
                                            title={`${etiqueta} · clic para ${abierta ? 'cerrarla' : 'abrirla'}`} aria-label={`${etiqueta}, ${abierta ? 'abierta' : 'cerrada'}`}
                                            style={abierta ? undefined : { flexDirection: 'column', gap: 0 }}>
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                                                {abierta ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronRight size={13} aria-hidden="true" />}
                                                {texto}
                                            </span>
                                            {!abierta && <span style={{ fontWeight: 500, fontSize: 10.5, color: 'var(--hist-text-muted)' }}>{rangoSemana(s)}</span>}
                                        </button>
                                    </th>
                                );
                            })}
                            <th rowSpan={2} className="hist-resumen" title="Puntualidad del mes hasta hoy: días puntuales / días trabajados">Punt.</th>
                            <th rowSpan={2} className="hist-resumen" title="Ausencias del mes hasta hoy">Aus.</th>
                        </tr>
                        <tr className="hist-fila-dias">
                            {semanas.filter((s) => abiertas.has(s.lunes)).flatMap((s) => s.enMes.map((f) => {
                                const d = indiceDia(f);
                                const esHoy = f === hoy;
                                return (
                                    <th key={f} className={`${esHoy ? 'hist-hoy' : ''}${banda(s)}`.trim() || undefined} style={{ minWidth: anchoDia, width: anchoDia }}
                                        title={esHoy ? `Hoy, ${fechaLarga(f)}` : fechaLarga(f)}>
                                        {compacta ? (
                                            <>
                                                <span className="hist-dia-letra">{LETRAS[d]}</span>
                                                <span className="hist-dia-num">{Number(f.slice(8))}</span>
                                            </>
                                        ) : (
                                            <>
                                                <span className="hist-dia-letra">{DIAS_CORTOS[d]}</span>
                                                <span className="hist-dia-num">{`${f.slice(8)}/${f.slice(5, 7)}`}{esHoy ? ' · hoy' : ''}</span>
                                            </>
                                        )}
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
                                                    {cerrado ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                                                    <span>{etiquetaGrupo(g.nombre)}</span>
                                                    <span className="hist-grupo-n">· {g.empleados.length} {g.empleados.length === 1 ? 'persona' : 'personas'}</span>
                                                </button>
                                            </td>
                                        </tr>
                                    )}
                                    {!cerrado && g.empleados.map((e) => (
                                        <FilaPersona key={e.users_company_id} e={e} semanas={semanas} abiertas={abiertas} hoy={hoy} anchoPastilla={anchoPastilla}
                                            banda={banda} sub={subtitulo?.(e)} hrefDia={hrefDia} tituloExtra={tituloExtra}
                                            onNombre={onNombre} alternarSemana={alternarSemana} resaltar={resaltar} />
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

const FilaPersona = ({ e, semanas, abiertas, hoy, anchoPastilla, banda, sub, hrefDia, tituloExtra, onNombre, alternarSemana, resaltar }) => {
    const mapa = Object.fromEntries((e.dias || []).map((d) => [d.fecha, d]));
    const mes = estadisticaDias(e.dias || [], hoy);
    return (
        <tr className="hist-fila">
            <td className="hist-col-nombre">
                <button type="button" className="hist-nombre-btn" onClick={(ev) => onNombre(e, ev.currentTarget)}
                    title={`${nombrePropio(e.nombre)} · clic para ver su estadística`}>
                    <span className="hist-avatar" aria-hidden="true">{iniciales(e.nombre)}</span>
                    <span className="hist-nombre-txt">
                        <span className="hist-nombre" style={{ display: 'block' }}>{nombrePropio(e.nombre)}</span>
                        {/* El nombre se corta con "…" en la columna: el distintivo de inhabilitado (§80) va en la segunda línea. */}
                        {sub
                            ? <span className="hist-sub" style={{ display: 'block' }}><ChipInhabilitado id={e.users_company_id} inicio />{sub}</span>
                            : <ChipInhabilitado id={e.users_company_id} inicio />}
                    </span>
                </button>
            </td>
            {semanas.map((s) => {
                if (!abiertas.has(s.lunes)) {
                    // Semana cerrada: un bloque con lo más grave de la semana (completa, aunque cruce de mes).
                    const futura = s.lunes > hoy;
                    const r = resumenSemanaCerrada(diasDeSemana(e, s), hoy, futura);
                    const desglose = futura
                        ? ([r.est.programados ? `${r.est.programados} día${r.est.programados === 1 ? '' : 's'} con novedad aprobada` : null,
                            r.est.novedades_proximas ? `${r.est.novedades_proximas} día${r.est.novedades_proximas === 1 ? '' : 's'} con novedad de RRHH programada` : null]
                            .filter(Boolean).join(', ') || 'todavía no llega')
                        : (CATEGORIAS_DIA.filter((c) => r.est[c.id] > 0).map((c) => `${r.est[c.id]} ${c.label.toLowerCase()}`).join(', ') || 'sin días registrados');
                    // Resaltando: la semana cerrada se resalta si tiene días de ese estado en el mes y muestra cuántos (igual que el chip).
                    const enSemana = resaltar ? diasDeSemana(e, s).filter((d) => s.enMes.includes(d.fecha) && d.fecha <= hoy && coincideResaltado(d, resaltar)).length : 0;
                    const lineasSemana = enSemana > 0 ? [`${enSemana} ${enSemana === 1 ? 'día' : 'días'}`] : r.lineas;
                    const texto = `${nombrePropio(e.nombre)} · semana ${s.numero} (${s.etiqueta}): ${desglose}`
                        + `${resaltar ? ` · ${enSemana} ${RESALTADOS[resaltar].toLowerCase()}` : ''} · clic para abrirla`;
                    return (
                        <td key={s.lunes} className="hist-celda hist-celda--cerrada">
                            <button type="button" className={`hist-est hist-est--${r.estilo}${enSemana > 0 ? ' hist-est--resaltado' : ''}`}
                                style={{ width: '100%', height: lineasSemana.length > 1 ? 40 : 34 }}
                                onClick={() => alternarSemana(s.lunes)} title={texto} aria-label={texto}>
                                {lineasSemana.map((l) => <span key={l}>{l}</span>)}
                            </button>
                        </td>
                    );
                }
                return s.enMes.map((f) => {
                    const celda = mapa[f];
                    const visual = estadoVisual(celda);
                    const texto = tituloDia(e, f, celda, visual, tituloExtra ? tituloExtra(e, f) : '');
                    const clases = ['hist-est', `hist-est--${visual.estilo}`, visual.conCambio ? 'hist-est--con-cambio' : '',
                        visual.estilo === 'turno' && visual.tarde ? 'hist-est--turno-tarde' : '', celda?.proxima ? 'hist-est--proxima' : '',
                        resaltar && f <= hoy && coincideResaltado(celda, resaltar) ? 'hist-est--resaltado' : ''].filter(Boolean).join(' ');
                    const lineas = lineasDia(visual, anchoPastilla);
                    return (
                        <td key={f} className={`hist-celda${f === hoy ? ' hist-celda--hoy' : banda(s)}${anchoPastilla < ANCHO_ESTRECHO ? ' hist-celda--estrecha' : ''}`}>
                            <Link to={hrefDia(e, f)} className={clases} title={texto} aria-label={texto}>
                                {lineas.map((l, i) => <span key={l} className={i === 1 ? 'hist-l2' : undefined}>{l}</span>)}
                            </Link>
                        </td>
                    );
                });
            })}
            <td className={`hist-resumen${mes.puntualidad == null ? ' hist-resumen--cero' : ''}`}>{mes.puntualidad != null ? `${mes.puntualidad} %` : '—'}</td>
            <td className={`hist-resumen${mes.ausente > 0 ? ' hist-resumen--alerta' : ' hist-resumen--cero'}`}>{mes.ausente}</td>
        </tr>
    );
};

export default GrillaHistorico;
