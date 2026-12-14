import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { SearchX, X, Loader2, Download } from 'lucide-react';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import { CampoBusqueda, Pastilla, CargandoVista, TONO } from '../ui';

function sumarDias(iso, n) {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

/**
 * "¿Quién no tiene horario?" (recursoshumanos §70, asistencia §123): empleados vigentes de todas las campañas con días
 * sin turno, descanso ni libre en el rango, por campaña, por centro de costo y por persona. Lo usan Workforce y el
 * Director de Tecnología.
 * - `consultar({ desde, hasta })`: promesa de axios con la respuesta de `/sin-horario`.
 * - `onVer({ idcampania, centro, persona, desde })`: lleva a la grilla. `centro` = id en texto ('' = todos) y
 *   `persona` = la fila de la persona (o null).
 */
const fechaDMA = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const DIAS_SEMANA = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const conDia = (iso) => `${DIAS_SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()]} ${fechaDMA(iso)}`;
// Quién debe cargarle el horario: el gestor de su asistencia (jefe de área, gestor puesto a mano, Jefe de Backoffice
// o Director de Formación), igual que domain/asistencia/horarioWorkforce.quienCargaHorario del backend (§132).
const quienCarga = (x) => {
    if (!x.gestor_nombre) return 'Sin jefe asignado';
    if (x.gestor_vigente === false) return `${nombrePropio(x.gestor_nombre)} — retirado, revisar jefe`;
    return `${nombrePropio(x.gestor_nombre)}${x.gestor_cargo ? ` (${primeraMayuscula(x.gestor_cargo)})` : ''}`;
};
const archivo = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase();

/**
 * Excel para reportar a las personas sin horario (asistencia.md §132): las personas con los filtros de la pantalla
 * (campaña, centro, búsqueda, "solo sin ningún horario"), una fila por persona y otra hoja con una fila por persona y
 * día sin horario; más el resumen por campaña y centro y los filtros usados.
 */
async function descargarExcelSinHorario({ datos, personas, filtro }) {
    const XLSX = await import('xlsx');
    const camp = datos.campanias.find((c) => String(c.idcampania) === filtro.campania);
    const centro = camp?.centros.find((c) => String(c.centro_costo_id) === filtro.centro);
    const libro = XLSX.utils.book_new();
    const hoja = (filas, anchos, nombre) => {
        const ws = XLSX.utils.json_to_sheet(filas.length ? filas : [{}], { header: Object.keys(anchos) });
        ws['!cols'] = Object.values(anchos).map((wch) => ({ wch }));
        if (filas.length) ws['!autofilter'] = { ref: ws['!ref'] };
        XLSX.utils.book_append_sheet(libro, ws, nombre);
    };
    hoja(personas.map((x) => ({
        'Cédula': x.numero_identificacion,
        Nombre: nombrePropio(x.nombre_propio),
        Cargo: x.cargo || '',
        'Campaña': primeraMayuscula(x.campania),
        'Centro de costo': x.centro_costo,
        'Debe cargar el horario': quienCarga(x),
        'Cédula de quien carga': x.gestor_cedula || '',
        'Días del rango': x.dias_con_horario + x.dias_sin_horario,
        'Días con horario': x.dias_con_horario,
        'Días sin horario': x.dias_sin_horario,
        'Fechas sin horario': (x.fechas_sin_horario || []).map(fechaDMA).join(', ')
    })), { 'Cédula': 14, Nombre: 34, Cargo: 28, 'Campaña': 24, 'Centro de costo': 24, 'Debe cargar el horario': 44, 'Cédula de quien carga': 14, 'Días del rango': 9, 'Días con horario': 9, 'Días sin horario': 9, 'Fechas sin horario': 60 }, 'Personas sin horario');
    hoja(personas.flatMap((x) => (x.fechas_sin_horario || []).map((f) => ({
        Fecha: conDia(f), 'Cédula': x.numero_identificacion, Nombre: nombrePropio(x.nombre_propio), Cargo: x.cargo || '',
        'Campaña': primeraMayuscula(x.campania), 'Centro de costo': x.centro_costo, 'Debe cargar el horario': quienCarga(x)
    }))), { Fecha: 16, 'Cédula': 14, Nombre: 34, Cargo: 28, 'Campaña': 24, 'Centro de costo': 24, 'Debe cargar el horario': 44 }, 'Días sin horario');
    // A quién reportarle: cuántas personas y días le faltan a cada responsable.
    const porResp = new Map();
    for (const x of personas) {
        const k = quienCarga(x);
        const r = porResp.get(k) ?? { 'Debe cargar el horario': k, 'Cédula de quien carga': x.gestor_cedula || '', Personas: 0, 'Sin ningún horario': 0, 'Días sin horario': 0 };
        r.Personas += 1;
        if (x.dias_con_horario === 0) r['Sin ningún horario'] += 1;
        r['Días sin horario'] += x.dias_sin_horario;
        porResp.set(k, r);
    }
    hoja([...porResp.values()].sort((a, b) => b.Personas - a.Personas), { 'Debe cargar el horario': 44, 'Cédula de quien carga': 14, Personas: 10, 'Sin ningún horario': 12, 'Días sin horario': 12 }, 'Por responsable');
    hoja(datos.campanias.flatMap((c) => c.centros.map((cc) => ({
        'Campaña': primeraMayuscula(c.campania), 'Centro de costo': cc.centro_costo, Empleados: cc.empleados,
        'Con días sin horario': cc.sin_horario, 'Sin ningún horario': cc.sin_ningun_horario, 'Días sin horario': cc.dias_sin_horario
    }))), { 'Campaña': 24, 'Centro de costo': 26, Empleados: 11, 'Con días sin horario': 12, 'Sin ningún horario': 12, 'Días sin horario': 12 }, 'Por campaña y centro');
    const filtros = XLSX.utils.aoa_to_sheet([
        ['Desde', fechaDMA(datos.desde)], ['Hasta', fechaDMA(datos.hasta)],
        ['Campaña', camp ? primeraMayuscula(camp.campania) : 'Todas'], ['Centro de costo', centro ? centro.centro_costo : 'Todos'],
        ['Búsqueda', filtro.q.trim() || '—'], ['Solo sin ningún horario', filtro.soloSinNinguno ? 'Sí' : 'No'],
        ['Personas en el Excel', personas.length], ['Empleados vigentes (todas las campañas)', datos.totales.empleados],
        ['Generado', new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' })],
        ['Nota', 'Sin horario = día sin turno, descanso ni libre asignado. Solo empleados vigentes.'],
        ['Debe cargar el horario', 'Quien gestiona su asistencia: el jefe de área, salvo gestor asignado; los backoffice, la Jefe de Backoffice; los formadores, el Director de Formación.']
    ]);
    filtros['!cols'] = [{ wch: 36 }, { wch: 70 }];
    XLSX.utils.book_append_sheet(libro, filtros, 'Filtros');
    const sufijo = [camp && archivo(camp.campania), centro && archivo(centro.centro_costo)].filter(Boolean).join('_');
    XLSX.writeFile(libro, `sin_horario${sufijo ? `_${sufijo}` : ''}_${datos.desde}_a_${datos.hasta}.xlsx`, { compression: true });
}

const ModalSinHorario = ({ consultar, desdeInicial, hastaInicial, onVer, onClose }) => {
    const [sin, setSin] = useState({ desde: desdeInicial, hasta: hastaInicial, campania: '', centro: '', q: '', soloSinNinguno: false });
    const [sinDatos, setSinDatos] = useState({ cargando: false, datos: null, error: null });

    const consultarSin = useCallback(async (filtro) => {
        setSinDatos((s) => ({ ...s, cargando: true, error: null }));
        try {
            const { data } = await consultar({ desde: filtro.desde, hasta: filtro.hasta });
            setSinDatos({ cargando: false, datos: data, error: null });
        } catch (err) {
            setSinDatos({ cargando: false, datos: null, error: err.response?.data?.message || 'No se pudo consultar quién no tiene horario' });
        }
    }, [consultar]);
    // Consulta al abrir con el rango inicial (la semana visible).
    useEffect(() => { consultarSin({ desde: desdeInicial, hasta: hastaInicial }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const sinCampanias = sinDatos.datos?.campanias ?? [];
    const sinCentros = sin.campania === '' ? [] : (sinCampanias.find((c) => String(c.idcampania) === sin.campania)?.centros ?? []);
    const sinPersonas = useMemo(() => {
        const q = sin.q.trim().toLowerCase();
        return (sinDatos.datos?.personas ?? []).filter((x) =>
            (sin.campania === '' || String(x.idcampania) === sin.campania)
            && (sin.centro === '' || String(x.centro_costo_id) === sin.centro)
            && (!sin.soloSinNinguno || x.dias_con_horario === 0)
            && (!q || (x.nombre_propio || '').toLowerCase().includes(q) || String(x.numero_identificacion || '').includes(q)));
    }, [sinDatos, sin]);
    const sinFilasResumen = sin.campania === ''
        ? sinCampanias.map((c) => ({ clave: `c${c.idcampania}`, nombre: primeraMayuscula(c.campania), g: c, idcampania: c.idcampania, centro: '' }))
        : sinCentros.map((c) => ({ clave: `cc${c.centro_costo_id}`, nombre: c.centro_costo, g: c, idcampania: Number(sin.campania), centro: c.centro_costo_id == null ? '' : String(c.centro_costo_id) }));
    const ver = (idcampania, centro, persona = null) => onVer({ idcampania, centro, persona, desde: sin.desde });
    const [descargando, setDescargando] = useState(false);
    const descargar = async () => {
        setDescargando(true);
        try {
            await descargarExcelSinHorario({ datos: sinDatos.datos, personas: sinPersonas, filtro: sin });
        } catch (err) {
            console.error('Error al generar el Excel de sin horario:', err);
            setSinDatos((s) => ({ ...s, error: 'No se pudo generar el Excel' }));
        } finally {
            setDescargando(false);
        }
    };

    return (
        <div className="ai-overlay" onClick={onClose}>
            <div className="ai-modal ai-modal--lg" style={{ maxWidth: 1000, width: '95vw' }} onClick={(ev) => ev.stopPropagation()}>
                <div className="ai-modal-head">
                    <span className="ai-modal-icon"><SearchX size={20} strokeWidth={1.75} /></span>
                    <div>
                        <h3 className="ai-modal-title">¿Quién no tiene horario?</h3>
                        <p className="ai-modal-sub">Empleados vigentes de todas las campañas con días sin turno, descanso ni libre en el rango. Máximo 31 días.</p>
                    </div>
                    <button type="button" className="ai-icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                </div>
                <div className="ai-modal-body ai-stack" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
                    <div className="ai-row" style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <div>
                            <label className="ai-label">Desde</label>
                            <input type="date" className="ai-input" style={{ width: 150 }} value={sin.desde} onChange={(e) => e.target.value && setSin({ ...sin, desde: e.target.value })} />
                        </div>
                        <div>
                            <label className="ai-label">Hasta</label>
                            <input type="date" className="ai-input" style={{ width: 150 }} value={sin.hasta} min={sin.desde} max={sumarDias(sin.desde, 30)} onChange={(e) => e.target.value && setSin({ ...sin, hasta: e.target.value })} />
                        </div>
                        <button type="button" className="ai-btn ai-btn--secondary" onClick={() => consultarSin(sin)} disabled={sinDatos.cargando || !sin.desde || !sin.hasta || sin.hasta < sin.desde}>
                            {sinDatos.cargando ? <Loader2 size={16} className="animate-spin" /> : <SearchX size={16} />} Consultar
                        </button>
                        <div style={{ minWidth: 180 }}>
                            <label className="ai-label">Campaña</label>
                            <select className="ai-input" value={sin.campania} onChange={(e) => setSin({ ...sin, campania: e.target.value, centro: '' })}>
                                <option value="">Todas las campañas</option>
                                {sinCampanias.filter((c) => c.idcampania != null).map((c) => <option key={c.idcampania} value={c.idcampania}>{primeraMayuscula(c.campania)} ({c.sin_horario})</option>)}
                            </select>
                        </div>
                        <div style={{ minWidth: 180 }}>
                            <label className="ai-label">Centro de costo</label>
                            <select className="ai-input" value={sin.centro} onChange={(e) => setSin({ ...sin, centro: e.target.value })} disabled={sin.campania === ''}>
                                <option value="">Todos los centros</option>
                                {sinCentros.filter((c) => c.centro_costo_id != null).map((c) => <option key={c.centro_costo_id} value={c.centro_costo_id}>{c.centro_costo} ({c.sin_horario})</option>)}
                            </select>
                        </div>
                    </div>

                    {sinDatos.error && <p style={{ color: 'var(--danger)', fontSize: 13 }}>{sinDatos.error}</p>}
                    {sinDatos.cargando && !sinDatos.datos && <CargandoVista />}
                    {sinDatos.datos && (
                        <>
                            <div className="ai-row" style={{ gap: 8, flexWrap: 'wrap', opacity: sinDatos.cargando ? 0.5 : 1 }}>
                                <Pastilla color={TONO.info}>{sinDatos.datos.totales.empleados} empleados vigentes</Pastilla>
                                <Pastilla color={sinDatos.datos.totales.sin_horario ? TONO.peligro : TONO.exito} punto>{sinDatos.datos.totales.sin_horario} con días sin horario</Pastilla>
                                <Pastilla color={sinDatos.datos.totales.sin_ningun_horario ? TONO.peligro : TONO.exito}>{sinDatos.datos.totales.sin_ningun_horario} sin ningún horario</Pastilla>
                                <Pastilla color={TONO.suave}>{sinDatos.datos.totales.dias_sin_horario} días sin horario</Pastilla>
                            </div>

                            <div style={{ fontWeight: 600, fontSize: 14 }}>{sin.campania === '' ? 'Por campaña' : 'Por centro de costo'}</div>
                            <div style={{ overflowX: 'auto', flexShrink: 0 }}>
                                <table className="ai-table" style={{ fontSize: 13 }}>
                                    <thead><tr><th>{sin.campania === '' ? 'Campaña' : 'Centro de costo'}</th><th className="ai-num">Empleados</th><th className="ai-num">Con días sin horario</th><th className="ai-num">Sin ningún horario</th><th className="ai-num">Días sin horario</th><th /></tr></thead>
                                    <tbody>
                                        {sinFilasResumen.map((f) => (
                                            <tr key={f.clave} style={f.g.sin_horario ? undefined : { opacity: 0.55 }}>
                                                <td>{f.nombre}</td>
                                                <td className="ai-num">{f.g.empleados}</td>
                                                <td className="ai-num" style={{ fontWeight: f.g.sin_horario ? 700 : 400, color: f.g.sin_horario ? 'var(--danger)' : undefined }}>{f.g.sin_horario}</td>
                                                <td className="ai-num">{f.g.sin_ningun_horario}</td>
                                                <td className="ai-num">{f.g.dias_sin_horario}</td>
                                                <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                                                    {sin.campania === '' && f.idcampania != null && f.g.sin_horario > 0 && (
                                                        <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => setSin({ ...sin, campania: String(f.idcampania), centro: '' })}>Centros</button>
                                                    )}{' '}
                                                    {f.idcampania != null && f.g.sin_horario > 0 && (
                                                        <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => ver(f.idcampania, f.centro)}>Ver</button>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            <div className="ai-row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                                <div style={{ fontWeight: 600, fontSize: 14 }}>Personas sin horario ({sinPersonas.length})</div>
                                <div className="ai-row" style={{ gap: 10, alignItems: 'center' }}>
                                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                                        <input type="checkbox" checked={sin.soloSinNinguno} onChange={(e) => setSin({ ...sin, soloSinNinguno: e.target.checked })} />
                                        Solo sin ningún horario
                                    </label>
                                    <CampoBusqueda value={sin.q} onChange={(q) => setSin({ ...sin, q })} placeholder="Buscar persona por nombre o cédula..." />
                                    <button type="button" className="ai-btn ai-btn--primary ai-btn--sm" onClick={descargar}
                                        disabled={descargando || sinDatos.cargando || sinPersonas.length === 0}
                                        title="Las personas de la lista, con los filtros de arriba, y sus fechas sin horario">
                                        {descargando ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Descargar Excel
                                    </button>
                                </div>
                            </div>
                            <div style={{ overflowX: 'auto', maxHeight: 320, overflowY: 'auto', flexShrink: 0 }}>
                                {sinPersonas.length === 0 ? <p className="ai-muted" style={{ fontSize: 13 }}>Nadie sin horario con ese filtro.</p> : (
                                    <table className="ai-table" style={{ fontSize: 13 }}>
                                        <thead><tr><th>Nombre</th><th>Cédula</th><th>Cargo</th><th>Campaña</th><th>Centro de costo</th><th className="ai-num">Días sin horario</th><th /></tr></thead>
                                        <tbody>
                                            {sinPersonas.map((x) => (
                                                <tr key={x.users_company_id}>
                                                    <td>{nombrePropio(x.nombre_propio)}</td>
                                                    <td className="ai-num">{x.numero_identificacion}</td>
                                                    <td>{x.cargo}</td>
                                                    <td>{primeraMayuscula(x.campania)}</td>
                                                    <td>{x.centro_costo}</td>
                                                    <td className="ai-num" style={{ color: x.dias_con_horario === 0 ? 'var(--danger)' : undefined, fontWeight: 600 }}>{x.dias_sin_horario} de {x.dias_con_horario + x.dias_sin_horario}</td>
                                                    <td style={{ textAlign: 'right' }}>
                                                        {x.idcampania != null && (
                                                            <button type="button" className="ai-btn ai-btn--secondary ai-btn--sm" onClick={() => ver(x.idcampania, x.centro_costo_id == null ? '' : String(x.centro_costo_id), x)}>Ver</button>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default ModalSinHorario;
