import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { nombrePropio } from '../../utils/formatoRRHH';
import { CELDA, claseDia, tardeExacto } from '../../utils/llegadaAsistencia';
import { textoNovedadAprobada, COLOR_CAMBIO_TURNO } from '../../utils/novedadesAsistencia';
import { semanasDelMes, CATEGORIAS_DIA, estadisticaDias, diasDeSemana } from '../../utils/historicoSemanas';

const LINEA = '1px solid var(--border)';
const LINEA_SEMANA = '2px solid var(--ink-subtle)';
const FONDO = 'var(--surface-100)';
const FIJA = { position: 'sticky', left: 0, background: FONDO, zIndex: 2 };

// La semana de hoy si hoy es de este mes; en un mes que ya pasó, ninguna (se abren todas).
const semanaDeHoy = (semanas, hoy) => semanas.find((s) => s.enMes.includes(hoy)) || null;

// "2026-11-24 · Llegó tarde (+5 min) · Incapacidad · Cambio de turno #4 aprobado · 10:00–17:30"
function tituloDia(fecha, celda, clase) {
    if (!celda) return `${fecha} · sin jornada`;
    const cfg = clase ? CELDA[clase] : null;
    const partes = [`${fecha} · ${cfg?.label || celda.estado}${celda.minutos_tarde > 0 ? ` (+${tardeExacto(celda.segundos_tarde, celda.minutos_tarde)})` : ''}`];
    if (celda.novedad) partes.push(celda.novedad.tipo);
    if (celda.novedad_asistencia) partes.push(textoNovedadAprobada(celda.novedad_asistencia));
    return partes.join(' · ');
}

/**
 * Grilla día × persona del histórico de asistencia (asistencia.md §105.1), la misma para jefes, directores y
 * coordinadores (EquipoMensual) y para financiera y Workforce (AsistenciaMensual):
 * - filas y columnas con línea, y una más gruesa entre semanas (lunes a domingo);
 * - la semana de hoy abierta y las demás cerradas en una columna con su resumen (barra por estados); un clic en la
 *   semana la abre o la cierra, y "Ver todas" / "Solo la actual" cambian todas. En un mes ya cerrado se abren todas;
 * - el personal agrupado (por centro de costo o cargo) con cada grupo desplegable.
 * `grupos` = [{ nombre, empleados }] (nombre null = sin encabezado). `hrefDia(e, fecha)` = su trazabilidad,
 * `subtitulo(e)` = la línea bajo el nombre, `tituloExtra(e, fecha)` = texto que se suma al del día (p. ej. el turno),
 * `onNombre(e)` = clic en el nombre (su estadística).
 */
const GrillaHistorico = ({ periodo, hoy, grupos, hrefDia, subtitulo, tituloExtra, onNombre, etiquetaGrupo = (n) => n }) => {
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

    const columnas = 1 + semanas.reduce((a, s) => a + (abiertas.has(s.lunes) ? s.enMes.length : 1), 0);
    const conGrupos = grupos.some((g) => g.nombre);
    const porFecha = (e) => Object.fromEntries((e.dias || []).map((d) => [d.fecha, d]));

    const boton = { all: 'unset', cursor: 'pointer' };
    const botonBarra = 'ai-btn ai-btn--secondary ai-btn--sm';

    return (
        <div style={{ padding: '4px 12px 12px' }}>
            <div className="ai-row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '6px 0 10px', fontSize: 12 }}>
                <span className="ai-muted">Semanas:</span>
                <button type="button" className={botonBarra} onClick={() => fijarAbiertas(todasAbiertas)} disabled={abiertas.size === semanas.length}>Ver todas</button>
                {actual && <button type="button" className={botonBarra} onClick={() => fijarAbiertas(soloActual)}>Solo la actual</button>}
                {conGrupos && (
                    <>
                        <span className="ai-muted" style={{ marginLeft: 12 }}>Grupos:</span>
                        <button type="button" className={botonBarra} onClick={() => setCerrados(new Set())} disabled={cerrados.size === 0}>Desplegar todos</button>
                        <button type="button" className={botonBarra} onClick={() => setCerrados(new Set(grupos.map((g) => g.nombre)))}>Contraer todos</button>
                    </>
                )}
                <span className="ai-muted" style={{ marginLeft: 'auto' }}>Clic en una semana para abrirla o cerrarla · en un nombre, su estadística</span>
            </div>

            <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', fontSize: 11, width: '100%', border: LINEA }}>
                    <thead>
                        <tr>
                            <th rowSpan={2} style={{ ...FIJA, zIndex: 3, textAlign: 'left', width: 230, minWidth: 200, padding: '4px 8px', border: LINEA, color: 'var(--mon-ink)' }}>Empleado</th>
                            {semanas.map((s) => {
                                const abierta = abiertas.has(s.lunes);
                                const esActual = actual?.lunes === s.lunes;
                                return (
                                    <th key={s.lunes} colSpan={abierta ? s.enMes.length : 1} rowSpan={abierta ? 1 : 2}
                                        style={{
                                            border: LINEA, borderLeft: LINEA_SEMANA, padding: '3px 4px', whiteSpace: 'nowrap',
                                            background: esActual ? 'color-mix(in srgb, var(--primary) 14%, transparent)' : 'var(--surface-0)',
                                            color: 'var(--mon-ink)', fontSize: 10.5, minWidth: abierta ? undefined : 46
                                        }}>
                                        <button type="button" onClick={() => alternarSemana(s.lunes)} style={{ ...boton, display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 700 }}
                                            title={`Semana ${s.numero}: ${s.etiqueta}${esActual ? ' (esta semana)' : ''} · clic para ${abierta ? 'cerrarla' : 'abrirla'}`}>
                                            {abierta ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                            {abierta && s.enMes.length >= 3 ? `Sem ${s.numero} · ${s.etiqueta}${esActual ? ' · esta semana' : ''}` : `S${s.numero}`}
                                        </button>
                                    </th>
                                );
                            })}
                        </tr>
                        <tr>
                            {semanas.filter((s) => abiertas.has(s.lunes)).flatMap((s) => s.enMes.map((f, i) => {
                                const esHoy = f === hoy;
                                const finde = [0, 6].includes(new Date(`${f}T00:00:00Z`).getUTCDay());
                                return (
                                    <th key={f} title={esHoy ? 'Hoy' : undefined} style={{
                                        border: LINEA, borderLeft: i === 0 ? LINEA_SEMANA : LINEA, minWidth: 22, padding: '2px 0', textAlign: 'center',
                                        background: esHoy ? 'var(--primary)' : FONDO, color: esHoy ? '#fff' : finde ? 'var(--ink-subtle)' : 'var(--mon-ink)',
                                        fontWeight: finde && !esHoy ? 400 : 700
                                    }}>{Number(f.slice(8))}</th>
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
                                        <tr>
                                            <td colSpan={columnas} className="ai-monitor-grupo" style={{ border: LINEA, padding: '5px 8px' }}>
                                                <button type="button" onClick={() => alternarGrupo(g.nombre)} style={{ ...boton, position: 'sticky', left: 8, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                                    title={cerrado ? 'Desplegar' : 'Contraer'} aria-expanded={!cerrado}>
                                                    {cerrado ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                                                    <span>{etiquetaGrupo(g.nombre)}</span>
                                                    <span className="ai-monitor-grupo-n">· {g.empleados.length} {g.empleados.length === 1 ? 'persona' : 'personas'}</span>
                                                </button>
                                            </td>
                                        </tr>
                                    )}
                                    {!cerrado && g.empleados.map((e) => {
                                        const mapa = porFecha(e);
                                        const sub = subtitulo?.(e);
                                        return (
                                            <tr key={e.users_company_id}>
                                                <td style={{ ...FIJA, border: LINEA, padding: '3px 8px', whiteSpace: 'nowrap', maxWidth: 230, overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--mon-ink)' }}>
                                                    <button type="button" onClick={() => onNombre(e)} title={`${nombrePropio(e.nombre)} · clic para ver su estadística`}
                                                        style={{ ...boton, display: 'block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 700, textDecoration: 'underline', textDecorationColor: 'var(--border)', textUnderlineOffset: 2 }}>{nombrePropio(e.nombre)}</div>
                                                        {sub && <div className="ai-muted" style={{ fontSize: 10, overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</div>}
                                                    </button>
                                                </td>
                                                {semanas.map((s) => {
                                                    if (!abiertas.has(s.lunes)) {
                                                        // Semana cerrada: una barra con cómo fueron sus días (completa, aunque cruce de mes).
                                                        const est = estadisticaDias(diasDeSemana(e, s), hoy);
                                                        const conDatos = CATEGORIAS_DIA.filter((c) => est[c.id] > 0);
                                                        const total = conDatos.reduce((a, c) => a + est[c.id], 0);
                                                        const futura = s.lunes > hoy;
                                                        const titulo = `Semana ${s.numero} (${s.etiqueta}): ${futura ? 'todavía no llega' : total ? conDatos.map((c) => `${est[c.id]} ${c.label.toLowerCase()}`).join(', ') : 'sin días registrados'}${est.programados ? ` · ${est.programados} con novedad aprobada` : ''} · clic para abrirla`;
                                                        return (
                                                            <td key={s.lunes} style={{ border: LINEA, borderLeft: LINEA_SEMANA, padding: '3px 4px', cursor: 'pointer', background: 'var(--surface-0)' }}
                                                                onClick={() => alternarSemana(s.lunes)} title={titulo}>
                                                                {futura ? (
                                                                    est.programados > 0 && <div style={{ height: 10, borderRadius: 3, background: CELDA.programado.bg }} />
                                                                ) : (
                                                                    <div style={{ display: 'flex', height: 10, borderRadius: 3, overflow: 'hidden', border: total ? 'none' : '1px dashed var(--border)' }}>
                                                                        {conDatos.map((c) => <span key={c.id} style={{ flex: est[c.id], background: c.color }} />)}
                                                                    </div>
                                                                )}
                                                            </td>
                                                        );
                                                    }
                                                    return s.enMes.map((f, i) => {
                                                        const celda = mapa[f];
                                                        const clase = claseDia(celda);
                                                        const cfg = clase ? CELDA[clase] : null;
                                                        const titulo = tituloDia(f, celda, clase) + (tituloExtra ? tituloExtra(e, f) : '');
                                                        // Punto azul: día con jornada cuyo turno salió de un cambio de turno aprobado (§103.2).
                                                        const conCambio = celda?.novedad_asistencia?.tipo === 'cambio_turno' && clase !== 'programado';
                                                        return (
                                                            <td key={f} style={{ border: LINEA, borderLeft: i === 0 ? LINEA_SEMANA : LINEA, padding: 2, background: f === hoy ? 'color-mix(in srgb, var(--primary) 8%, transparent)' : undefined }}>
                                                                <Link to={hrefDia(e, f)} title={titulo} aria-label={titulo}
                                                                    style={{
                                                                        display: 'block', width: '100%', minWidth: 16, height: 18, borderRadius: 3, position: 'relative',
                                                                        background: cfg ? cfg.bg : 'transparent'
                                                                    }}>
                                                                    {conCambio && (
                                                                        <span aria-hidden="true" style={{ position: 'absolute', top: -2, right: -2, width: 7, height: 7, borderRadius: '50%', background: COLOR_CAMBIO_TURNO, boxShadow: `0 0 0 1.5px ${FONDO}` }} />
                                                                    )}
                                                                </Link>
                                                            </td>
                                                        );
                                                    });
                                                })}
                                            </tr>
                                        );
                                    })}
                                </React.Fragment>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default GrillaHistorico;
