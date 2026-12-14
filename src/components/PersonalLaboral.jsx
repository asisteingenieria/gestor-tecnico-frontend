import React, { useEffect, useMemo, useState } from 'react';
import { Users, UserCheck, UserX, Download, Loader2, Briefcase, X } from 'lucide-react';
import { userCompanyService } from '../services/api';
import { nombrePropio, primeraMayuscula } from '../utils/formatoRRHH';
import { guardarRespuesta, mensajeDeErrorBlob } from '../utils/descargaExcel';
import FiltroChip from './FiltroChip';
import Pagination from './Pagination';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, Pastilla, AvatarVista, CargandoVista, VistaVacia, TONO, COLOR_EMPLEADO } from './ui';

// Personal de la empresa para Workforce (claude/modulo recursoshumanos.md §65): solo información laboral, en solo
// lectura. El servidor manda una lista blanca de campos (utils/workforce.js): nada personal, ni salario, ni documentos.
// Estado y rango de fechas los filtra el servidor; búsqueda y campaña, la pantalla. El Excel lleva los cuatro filtros.

const PAGE_SIZE = 25;
const ESTADOS = [
    { valor: 'activo', etiqueta: 'Activo' },
    { valor: 'periodo_prueba', etiqueta: 'Periodo de prueba' },
    { valor: 'suspendido', etiqueta: 'Suspendido' },
    { valor: 'inactivo', etiqueta: 'Inactivo' },
    { valor: 'retirado', etiqueta: 'Retirado' }
];
const VALOR_ESTADO = Object.fromEntries(ESTADOS.map(e => [e.etiqueta, e.valor]));
const CAMPOS_FECHA = [
    { valor: 'ingreso', etiqueta: 'Fecha de ingreso' },
    { valor: 'retiro', etiqueta: 'Fecha de retiro' },
    { valor: 'registro', etiqueta: 'Fecha de registro' },
    { valor: 'registro_retiro', etiqueta: 'Registro del retiro' }
];
const SEPARADOR = '|';
const VIGENTES = ['activo', 'periodo_prueba'];

const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const fmtFecha = (iso) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('es-CO', { timeZone: 'UTC' }) : '—');

// Ficha laboral: [clave, etiqueta, ¿fecha?]
const SECCIONES = [
    ['Contrato', [['estado', 'Estado'], ['tipo_contrato', 'Tipo de contrato'], ['empresa', 'Empresa'], ['fecha_ingreso', 'Fecha de ingreso', true],
        ['fecha_fin_periodo_prueba', 'Fin periodo de prueba', true], ['fecha_fin_contrato', 'Fin de contrato', true]]],
    ['Cargo y ubicación', [['cliente', 'Cliente'], ['campania', 'Campaña'], ['area', 'Área'], ['cargo', 'Cargo'],
        ['centro_costo', 'Centro de costo'], ['centro_costo_codigo', 'Código centro de costo'], ['ciudad_trabajo', 'Ciudad donde labora'],
        ['piso', 'Piso'], ['modalidad', 'Modalidad'], ['oleada', 'Oleada']]],
    ['Jefaturas', [['director_area', 'Director de área'], ['jefe_area', 'Jefe de área'], ['jefe_inmediato', 'Jefe inmediato'],
        ['gestor_asistencia', 'Gestor de asistencia'], ['analista_encargado', 'Analista encargado']]],
    ['Retiro', [['fecha_retiro', 'Fecha de retiro', true], ['fecha_ultima_conexion', 'Fecha última conexión', true], ['retiro_registrado_en', 'Retiro registrado en el sistema', true],
        ['tipo_retiro', 'Tipo de retiro'], ['motivo_retiro', 'Motivo de retiro']]]
];

const FichaLaboral = ({ empleado: e, onClose }) => (
    <div className="ai-overlay ai-scope" onClick={onClose}>
        <div className="ai-modal" style={{ maxWidth: 720, maxHeight: '92vh', overflowY: 'auto' }} onClick={(ev) => ev.stopPropagation()}>
            <div className="ai-modal-head">
                <div className="ai-modal-icon"><Briefcase size={20} /></div>
                <div>
                    <h2 className="ai-modal-title">{nombrePropio(e.nombre)}</h2>
                    <p className="ai-modal-sub">CC {e.cedula} · información laboral</p>
                </div>
                <button onClick={onClose} className="ai-icon-btn" aria-label="Cerrar"><X size={18} /></button>
            </div>
            <div className="ai-modal-body">
                <div className="ai-stack">
                    {SECCIONES
                        .filter(([titulo]) => titulo !== 'Retiro' || e.fecha_retiro || e.tipo_retiro)
                        .map(([titulo, campos]) => (
                            <div key={titulo}>
                                <p className="ai-overline" style={{ marginBottom: 8 }}>{titulo}</p>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 14 }}>
                                    {campos.map(([clave, etiqueta, esFecha]) => (
                                        <div key={clave}>
                                            <p className="ai-muted" style={{ fontSize: 12, marginBottom: 2 }}>{etiqueta}</p>
                                            <p style={{ fontSize: 14, color: 'var(--ink)', margin: 0 }}>
                                                {esFecha ? fmtFecha(e[clave]) : (e[clave] ? (clave.startsWith('jefe') || clave.startsWith('director') || clave.startsWith('gestor') || clave.startsWith('analista') ? nombrePropio(e[clave]) : e[clave]) : '—')}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                </div>
            </div>
            <div className="ai-modal-foot">
                <button type="button" onClick={onClose} className="ai-btn ai-btn--secondary">Cerrar</button>
            </div>
        </div>
    </div>
);

const PersonalLaboral = () => {
    const [empleados, setEmpleados] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [aviso, setAviso] = useState('');
    const [descargando, setDescargando] = useState(false);
    const [busqueda, setBusqueda] = useState('');
    const [filtroEstados, setFiltroEstados] = useState(new Set(['Activo', 'Periodo de prueba']));
    const [filtroCampanias, setFiltroCampanias] = useState(new Set());
    const [campoFecha, setCampoFecha] = useState('ingreso');
    const [campoManual, setCampoManual] = useState(false);
    const [desde, setDesde] = useState('');
    const [hasta, setHasta] = useState('');
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZE);
    const [detalle, setDetalle] = useState(null);

    const rangoInvalido = Boolean(desde && hasta && desde > hasta);
    // Si solo se filtran retirados/inactivos, el rango va sobre el día en que se registró el retiro (§71), hasta
    // que el usuario elija el tipo de fecha a mano.
    useEffect(() => {
        if (campoManual) return;
        const soloRetiros = filtroEstados.size > 0 && [...filtroEstados].every(t => t === 'Retirado' || t === 'Inactivo');
        setCampoFecha(soloRetiros ? 'registro_retiro' : 'ingreso');
    }, [filtroEstados, campoManual]);
    // Al filtrar retirados/inactivos se ve el día en que se registró el retiro (§71).
    const verRetiroRegistrado = filtroEstados.has('Retirado') || filtroEstados.has('Inactivo');
    // Filtros del servidor (los mismos de la descarga de empleados, §56).
    const paramsServidor = useMemo(() => {
        const p = {};
        if (filtroEstados.size) p.estados = [...filtroEstados].map(e => VALOR_ESTADO[e]).join(',');
        if (desde || hasta) {
            p.campoFecha = campoFecha;
            if (desde) p.desde = desde;
            if (hasta) p.hasta = hasta;
        }
        return p;
    }, [filtroEstados, campoFecha, desde, hasta]);

    useEffect(() => {
        if (rangoInvalido) return;
        let vigente = true;
        setLoading(true);
        userCompanyService.getPersonalLaboral(paramsServidor)
            .then(({ data }) => { if (vigente) { setEmpleados(data.empleados || []); setError(''); } })
            .catch((err) => { if (vigente) setError(err?.response?.data?.message || 'No se pudo cargar el personal'); })
            .finally(() => { if (vigente) setLoading(false); });
        return () => { vigente = false; };
    }, [paramsServidor, rangoInvalido]);

    useEffect(() => { setPage(1); }, [busqueda, filtroCampanias, paramsServidor]);

    const opcionesCampania = useMemo(
        () => [...new Set(empleados.map(e => e.campania || 'Sin campaña'))].sort((a, b) => a.localeCompare(b, 'es')),
        [empleados]
    );

    const termino = sinTildes(busqueda);
    const filtrados = empleados.filter(e => {
        if (termino && ![e.nombre, e.cedula, e.cargo, e.campania].some(v => sinTildes(v).includes(termino))) return false;
        if (filtroCampanias.size && !filtroCampanias.has(e.campania || 'Sin campaña')) return false;
        return true;
    });
    const vigentes = filtrados.filter(e => VIGENTES.includes(e.estado_contrato)).length;
    const retirados = filtrados.filter(e => ['retirado', 'inactivo'].includes(e.estado_contrato)).length;
    const totalPages = Math.max(1, Math.ceil(filtrados.length / pageSize));
    const pagina = filtrados.slice((page - 1) * pageSize, page * pageSize);

    const descargar = async () => {
        setDescargando(true);
        setError('');
        setAviso('');
        try {
            const params = { ...paramsServidor };
            if (busqueda.trim()) params.q = busqueda.trim();
            if (filtroCampanias.size) params.campanias = [...filtroCampanias].join(SEPARADOR);
            const response = await userCompanyService.exportarPersonalLaboral(params);
            guardarRespuesta(response, 'personal_laboral.xlsx');
            const total = response.headers?.['x-total-empleados'];
            setAviso(total != null ? `Se descargaron ${total} empleado${total === '1' ? '' : 's'}.` : 'Descarga lista.');
        } catch (err) {
            setError(await mensajeDeErrorBlob(err, 'No se pudo descargar el Excel de personal'));
        } finally {
            setDescargando(false);
        }
    };

    const hayFiltros = Boolean(busqueda) || filtroCampanias.size > 0 || Boolean(desde || hasta);

    return (
        <div className="ai-scope">
            <div className="ai-content">
                <EncabezadoVista icono={Users} titulo="Personal" subtitulo="Información laboral de los empleados · solo consulta">
                    <button type="button" className="ai-monitor-btn" onClick={descargar} disabled={descargando || loading || rangoInvalido}
                        title="Excel con el personal que se ve en la tabla, con los filtros aplicados">
                        {descargando ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} strokeWidth={2} />}
                        {descargando ? 'Descargando…' : 'Descargar Excel'}
                    </button>
                </EncabezadoVista>

                {error && <div style={{ marginBottom: 12 }}><Pastilla color={TONO.peligro} punto>{error}</Pastilla></div>}
                {aviso && <div style={{ marginBottom: 12 }}><Pastilla color={TONO.exito} punto>{aviso}</Pastilla></div>}

                <Mosaicos>
                    <Mosaico color={TONO.info} icono={Users} valor={filtrados.length} label="Empleados"
                        detalle={hayFiltros ? `Según los filtros · ${empleados.length} con el estado elegido` : null} />
                    <Mosaico color={TONO.exito} icono={UserCheck} valor={vigentes} label="Vigentes" detalle="activos y en periodo de prueba" />
                    <Mosaico color={TONO.peligro} icono={UserX} valor={retirados} label="Retirados" detalle="retirados e inactivos" />
                </Mosaicos>

                <BarraFiltros>
                    <CampoBusqueda value={busqueda} onChange={setBusqueda} placeholder="Buscar por nombre, cédula, cargo o campaña..." />
                    <FiltroChip etiqueta="Estado" opciones={ESTADOS.map(e => e.etiqueta)} seleccion={filtroEstados} onChange={setFiltroEstados} />
                    <FiltroChip etiqueta="Campaña" opciones={opcionesCampania} seleccion={filtroCampanias} onChange={setFiltroCampanias} />
                </BarraFiltros>

                <BarraFiltros>
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Rango sobre
                        <select className="ai-input" style={{ width: 'auto', flex: 'none' }} value={campoFecha} onChange={(e) => { setCampoFecha(e.target.value); setCampoManual(true); }}>
                            {CAMPOS_FECHA.map(({ valor, etiqueta }) => <option key={valor} value={valor}>{etiqueta}</option>)}
                        </select>
                    </label>
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Desde
                        <input type="date" className="ai-input" style={{ width: 'auto', flex: 'none' }} value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} />
                    </label>
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Hasta
                        <input type="date" className="ai-input" style={{ width: 'auto', flex: 'none' }} value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
                    </label>
                    {(desde || hasta) && (
                        <button type="button" className="ai-btn ai-btn--ghost ai-btn--sm" onClick={() => { setDesde(''); setHasta(''); }}>Quitar rango</button>
                    )}
                    {rangoInvalido && <span style={{ color: 'var(--danger)', fontSize: 13 }}>La fecha Desde no puede ser posterior a Hasta</span>}
                </BarraFiltros>

                {loading ? (
                    <CargandoVista />
                ) : filtrados.length === 0 ? (
                    <VistaVacia icono={Users}>Ningún empleado coincide con los filtros.</VistaVacia>
                ) : (
                    <div className="ai-monitor-tabla-wrap" style={{ marginBottom: 12 }}>
                        <table className="ai-monitor-tabla ai-monitor-tabla--simple">
                            <thead>
                                <tr>
                                    <th>Empleado</th>
                                    <th>Cargo</th>
                                    <th>Campaña</th>
                                    <th>Centro de costo</th>
                                    <th>Estado</th>
                                    <th>Ingreso</th>
                                    <th>Jefe inmediato</th>
                                    {verRetiroRegistrado && <th>Retiro registrado</th>}
                                    {verRetiroRegistrado && <th>Última conexión</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {pagina.map(e => (
                                    <tr key={e.id} className="is-clicable" onClick={() => setDetalle(e)} title="Ver información laboral">
                                        <td className="ai-monitor-nombre">
                                            <span>
                                                <AvatarVista />
                                                <span>
                                                    {nombrePropio(e.nombre).toUpperCase()}
                                                    <span className="ai-monitor-sub">CC {e.cedula}</span>
                                                </span>
                                            </span>
                                        </td>
                                        <td className="ai-muted">{e.cargo ? primeraMayuscula(e.cargo) : '—'}</td>
                                        <td className="ai-muted">{e.campania ? primeraMayuscula(e.campania) : '—'}</td>
                                        <td className="ai-muted">{e.centro_costo || '—'}</td>
                                        <td><Pastilla color={COLOR_EMPLEADO[e.estado_contrato] || COLOR_EMPLEADO.sin_contrato} punto>{e.estado}</Pastilla></td>
                                        <td className="ai-muted">{fmtFecha(e.fecha_ingreso)}</td>
                                        <td className="ai-muted">{e.jefe_inmediato ? nombrePropio(e.jefe_inmediato) : '—'}</td>
                                        {verRetiroRegistrado && <td className="ai-muted" title="Día en que RRHH lo pasó a retirado en el sistema">{fmtFecha(e.retiro_registrado_en)}</td>}
                                        {verRetiroRegistrado && <td className="ai-muted" title="Fecha última conexión que RRHH registró en el retiro">{fmtFecha(e.fecha_ultima_conexion)}</td>}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                <Pagination
                    page={page}
                    totalPages={totalPages}
                    totalItems={filtrados.length}
                    pageSize={pageSize}
                    onPageChange={setPage}
                    onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
                    etiqueta="empleados"
                />
            </div>

            {detalle && <FichaLaboral empleado={detalle} onClose={() => setDetalle(null)} />}
        </div>
    );
};

export default PersonalLaboral;
