import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { novedadRrhhService } from '../services/api';
import NovedadForm from './NovedadForm';
import Pagination from './Pagination';
import { nombrePropio, claseCampania, primeraMayuscula } from '../utils/formatoRRHH';
import NovedadDetalleModal from './NovedadDetalleModal';
import SelectorConsultaRrhh from './SelectorConsultaRrhh';
import FiltroChip from './FiltroChip';
import { esVacaciones, detalleVacaciones } from '../utils/camposNovedad';
import { ClipboardList, Plus, Edit3, Trash2, AlertCircle, FileCheck, FileText, Eye, Download, Loader2, FileWarning, CalendarDays, CheckCircle2 } from 'lucide-react';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, Pastilla, AvatarVista, CargandoVista, VistaVacia, TONO, colorTipoNovedad } from './ui';

const PAGE_SIZE = 10;

// Filtros y descarga del consolidado (claude/modulo recursoshumanos.md §57). La descarga manda los mismos
// filtros al backend (utils/reporteNovedades.js), que los aplica igual, así que el Excel trae lo que se ve.
const CAMPOS_RANGO = [
    { valor: 'registro', etiqueta: 'Fecha de registro' },
    { valor: 'inicial', etiqueta: 'Fecha inicial' },
    { valor: 'final', etiqueta: 'Fecha final' }
];
const ETIQUETA_CAMPO_RANGO = Object.fromEntries(CAMPOS_RANGO.map(({ valor, etiqueta }) => [valor, etiqueta]));
// Estado de los soportes: el documento del expediente (098) trae los soportes juntos y cuenta como soportada.
const SOPORTES = [
    { valor: 'expediente', etiqueta: 'Documento del expediente' },
    { valor: 'completos', etiqueta: 'Soportes completos' },
    { valor: 'pendientes', etiqueta: 'Soportes pendientes' },
    { valor: 'no_requiere', etiqueta: 'No requiere soportes' }
];
const VALOR_SOPORTE = Object.fromEntries(SOPORTES.map(({ valor, etiqueta }) => [etiqueta, valor]));
const SIN_CAMPANIA = 'Sin campaña';
const SEPARADOR = '|';

const estadoSoportes = (n) => {
    if (Number(n.documentos_expediente) > 0) return 'expediente';
    const requeridos = Number(n.soportes_requeridos) || 0;
    if (requeridos === 0) return 'no_requiere';
    return (Number(n.soportes_cargados) || 0) >= requeridos ? 'completos' : 'pendientes';
};
// Día 'YYYY-MM-DD': las fechas de la novedad son DATE (medianoche UTC); el registro es un instante UTC → día de Bogotá.
const diaDate = (v) => {
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
};
const diaBogota = (v) => {
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d) ? null : d.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
};
const diaDelRango = (n, campo) => (
    campo === 'inicial' ? diaDate(n.fecha_inicial) : campo === 'final' ? diaDate(n.fecha_final) : diaBogota(n.created_at)
);
const fmtRegistro = (v) => {
    if (!v) return '—';
    const d = new Date(v);
    return isNaN(d) ? '—' : d.toLocaleString('es-CO', {
        timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
};

// El servidor responde los errores como JSON, pero la petición pide un blob.
async function mensajeDeError(err) {
    const data = err?.response?.data;
    if (data instanceof Blob) {
        try { return JSON.parse(await data.text()).message; } catch { /* no era JSON */ }
    }
    return data?.message || 'No se pudo descargar el Excel de novedades';
}

// `soloLectura`: consulta de la Directora de Gestión Humana desde su portal (recursoshumanos §64): ve, filtra y
// descarga, sin crear, editar ni eliminar.
// `workforce` (recursoshumanos §65): misma consulta en solo lectura, sin diagnóstico ni documentos.
const NovedadesRRHH = ({ soloLectura = false, workforce = false }) => {
    const { isRecursosHumanos, canConsultarRrhh, isWorkforce } = useAuth();
    const [novedades, setNovedades] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [showCreateForm, setShowCreateForm] = useState(false);
    const [showEditForm, setShowEditForm] = useState(false);
    const [selectedNovedad, setSelectedNovedad] = useState(null);
    const [detalle, setDetalle] = useState(null);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(PAGE_SIZE);
    const [filtroTipos, setFiltroTipos] = useState(new Set());
    const [filtroCampanias, setFiltroCampanias] = useState(new Set());
    const [filtroSoportes, setFiltroSoportes] = useState(new Set());
    const [rangoCampo, setRangoCampo] = useState('registro');
    const [rangoDesde, setRangoDesde] = useState('');
    const [rangoHasta, setRangoHasta] = useState('');
    const [descargando, setDescargando] = useState(false);
    const [avisoDescarga, setAvisoDescarga] = useState('');

    useEffect(() => {
        fetchNovedades();
    }, []);

    useEffect(() => {
        setPage(1);
    }, [searchTerm, filtroTipos, filtroCampanias, filtroSoportes, rangoCampo, rangoDesde, rangoHasta]);

    const fetchNovedades = async () => {
        try {
            setLoading(true);
            const response = await novedadRrhhService.getAll();
            setNovedades(response.data.novedades);
            setError('');
        } catch (err) {
            console.error('Error al cargar novedades:', err);
            setError('Error al cargar las novedades');
        } finally {
            setLoading(false);
        }
    };

    const handleCreate = () => {
        setSelectedNovedad(null);
        setShowCreateForm(true);
    };

    const handleEdit = (novedad) => {
        setSelectedNovedad(novedad);
        setShowEditForm(true);
    };

    const handleFormSuccess = async () => {
        await fetchNovedades();
        setShowCreateForm(false);
        setShowEditForm(false);
    };

    const handleDelete = async (id) => {
        if (!window.confirm('¿Está seguro de que desea eliminar esta novedad?')) return;
        try {
            await novedadRrhhService.delete(id);
            await fetchNovedades();
        } catch (err) {
            console.error('Error al eliminar novedad:', err);
            setError('Error al eliminar la novedad');
        }
    };

    const opcionesTipo = useMemo(
        () => [...new Set(novedades.map(n => n.tipo_novedad_nombre).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
        [novedades]
    );
    const opcionesCampania = useMemo(
        () => [...new Set(novedades.map(n => n.campania_nombre || SIN_CAMPANIA))].sort((a, b) => a.localeCompare(b, 'es')),
        [novedades]
    );

    const busqueda = searchTerm.trim();
    const hayRango = Boolean(rangoDesde || rangoHasta);
    const rangoInvalido = Boolean(rangoDesde && rangoHasta && rangoDesde > rangoHasta);
    const soportesElegidos = [...filtroSoportes].map(e => VALOR_SOPORTE[e]);

    const filtered = novedades.filter(n => {
        const q = busqueda.toLowerCase();
        if (q && !(
            (n.empleado_nombre || '').toLowerCase().includes(q) ||
            String(n.empleado_identificacion || '').includes(busqueda) ||
            (n.tipo_novedad_nombre || '').toLowerCase().includes(q) ||
            (n.campania_nombre || '').toLowerCase().includes(q)
        )) return false;
        if (filtroTipos.size && !filtroTipos.has(n.tipo_novedad_nombre)) return false;
        if (filtroCampanias.size && !filtroCampanias.has(n.campania_nombre || SIN_CAMPANIA)) return false;
        if (soportesElegidos.length && !soportesElegidos.includes(estadoSoportes(n))) return false;
        if (hayRango && !rangoInvalido) {
            const dia = diaDelRango(n, rangoCampo);
            if (!dia || (rangoDesde && dia < rangoDesde) || (rangoHasta && dia > rangoHasta)) return false;
        }
        return true;
    });

    const hayFiltros = Boolean(busqueda) || filtroTipos.size > 0 || filtroCampanias.size > 0 || filtroSoportes.size > 0 || hayRango;
    const limpiarFiltros = () => {
        setSearchTerm('');
        setFiltroTipos(new Set());
        setFiltroCampanias(new Set());
        setFiltroSoportes(new Set());
        setRangoCampo('registro');
        setRangoDesde('');
        setRangoHasta('');
    };

    // Descarga lo que se ve: los mismos filtros van al backend, que los aplica con la misma regla.
    const descargarExcel = async () => {
        setAvisoDescarga('');
        setError('');
        setDescargando(true);
        try {
            const params = {};
            if (busqueda) params.q = busqueda;
            if (filtroTipos.size) params.tipos = [...filtroTipos].join(SEPARADOR);
            if (filtroCampanias.size) params.campanias = [...filtroCampanias].join(SEPARADOR);
            if (soportesElegidos.length) params.soportes = soportesElegidos.join(',');
            if (hayRango) {
                params.campoFecha = rangoCampo;
                if (rangoDesde) params.desde = rangoDesde;
                if (rangoHasta) params.hasta = rangoHasta;
            }
            const response = await novedadRrhhService.exportar(params);
            const disposicion = response.headers?.['content-disposition'] || '';
            const nombre = disposicion.match(/filename="?([^"]+)"?/)?.[1] || 'novedades.xlsx';
            const total = response.headers?.['x-total-novedades'];
            const url = URL.createObjectURL(response.data);
            const a = document.createElement('a');
            a.href = url;
            a.download = nombre;
            a.click();
            URL.revokeObjectURL(url);
            setAvisoDescarga(total != null ? `Se descargaron ${total} novedad${total === '1' ? '' : 'es'}.` : 'Descarga lista.');
        } catch (err) {
            console.error('Error al descargar novedades:', err);
            setError(await mensajeDeError(err));
        } finally {
            setDescargando(false);
        }
    };

    const fmtFecha = (v) => v ? new Date(v).toLocaleDateString('es-CO', { timeZone: 'UTC' }) : '—';

    // Mosaicos: los de soportes filtran por "Soportes" (un solo valor; otro clic lo quita).
    const etiquetaSoporte = (valor) => SOPORTES.find(s => s.valor === valor).etiqueta;
    const cuentaSoporte = (valor) => filtered.filter(n => estadoSoportes(n) === valor).length;
    const soporteActivo = (valor) => filtroSoportes.size === 1 && filtroSoportes.has(etiquetaSoporte(valor));
    const filtrarSoporte = (valor) => setFiltroSoportes(soporteActivo(valor) ? new Set() : new Set([etiquetaSoporte(valor)]));
    const totalDias = filtered.reduce((a, n) => a + (Number(n.total_dias) || 0), 0);

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);


    if (!isRecursosHumanos && !(soloLectura && canConsultarRrhh) && !(workforce && isWorkforce)) {
        return (
            <div className="ai-scope">
                <div className="ai-content" style={{ alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
                    <div className="ai-card" style={{ padding: 32, textAlign: 'center', maxWidth: 360 }}>
                        <AlertCircle size={40} style={{ margin: '0 auto 12px', color: 'var(--danger)' }} />
                        <h2 style={{ font: '600 20px/28px var(--font-display)', margin: '0 0 6px' }}>Acceso denegado</h2>
                        <p className="ai-muted">Solo Recursos Humanos puede acceder a esta sección.</p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="ai-scope">
            <div className="ai-content">
                <EncabezadoVista
                    icono={ClipboardList}
                    titulo="Consolidado de novedades"
                    subtitulo="Incapacidades, licencias y demás novedades de RRHH por empleado"
                >
                    {soloLectura && !workforce && <SelectorConsultaRrhh />}
                    <button
                        type="button"
                        onClick={descargarExcel}
                        className="ai-monitor-btn"
                        disabled={descargando || rangoInvalido}
                        title="Excel con las novedades que se ven en la tabla, con los filtros aplicados"
                    >
                        {descargando ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} strokeWidth={2} />}
                        {descargando ? 'Descargando…' : 'Descargar Excel'}
                    </button>
                    {!soloLectura && !workforce && (
                        <button type="button" onClick={handleCreate} className="ai-monitor-btn ai-monitor-btn--primario">
                            <Plus size={15} strokeWidth={2} /> Nueva novedad
                        </button>
                    )}
                </EncabezadoVista>

                {error && <div style={{ marginBottom: 12 }}><Pastilla color={TONO.peligro} punto>{error}</Pastilla></div>}
                {avisoDescarga && <div style={{ marginBottom: 12 }}><Pastilla color={TONO.exito} punto>{avisoDescarga}</Pastilla></div>}

                <Mosaicos>
                    <Mosaico
                        color={TONO.info} icono={ClipboardList} valor={filtered.length} label="Novedades"
                        detalle={hayFiltros ? `Según los filtros · ${novedades.length} en total` : null}
                    />
                    <Mosaico color={TONO.alerta} icono={FileWarning} valor={cuentaSoporte('pendientes')} label="Soportes pendientes"
                        activo={soporteActivo('pendientes')} onClick={() => filtrarSoporte('pendientes')} />
                    <Mosaico color={TONO.exito} icono={CheckCircle2} valor={cuentaSoporte('completos')} label="Soportes completos"
                        activo={soporteActivo('completos')} onClick={() => filtrarSoporte('completos')} />
                    <Mosaico color={TONO.acento} icono={FileText} valor={cuentaSoporte('expediente')} label="Con documento del expediente"
                        activo={soporteActivo('expediente')} onClick={() => filtrarSoporte('expediente')} />
                    <Mosaico color={TONO.cian} icono={CalendarDays} valor={totalDias.toLocaleString('es-CO')} label="Días" />
                </Mosaicos>

                <BarraFiltros>
                    <CampoBusqueda value={searchTerm} onChange={setSearchTerm} placeholder="Buscar por empleado, identificación, tipo de novedad o campaña..." />
                    <FiltroChip etiqueta="Tipo" opciones={opcionesTipo} seleccion={filtroTipos} onChange={setFiltroTipos} />
                    <FiltroChip etiqueta="Campaña" opciones={opcionesCampania} seleccion={filtroCampanias} onChange={setFiltroCampanias} />
                    <FiltroChip etiqueta="Soportes" opciones={SOPORTES.map(s => s.etiqueta)} seleccion={filtroSoportes} onChange={setFiltroSoportes} />
                </BarraFiltros>

                <BarraFiltros>
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Rango sobre
                        <select className="ai-input" style={{ width: 'auto', flex: 'none' }} value={rangoCampo} onChange={(e) => setRangoCampo(e.target.value)}>
                            {CAMPOS_RANGO.map(({ valor, etiqueta }) => <option key={valor} value={valor}>{etiqueta}</option>)}
                        </select>
                    </label>
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Desde
                        <input type="date" className="ai-input" style={{ width: 'auto', flex: 'none' }} value={rangoDesde} max={rangoHasta || undefined} onChange={(e) => setRangoDesde(e.target.value)} />
                    </label>
                    <label className="ai-row" style={{ gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--ink-muted)' }}>
                        Hasta
                        <input type="date" className="ai-input" style={{ width: 'auto', flex: 'none' }} value={rangoHasta} min={rangoDesde || undefined} onChange={(e) => setRangoHasta(e.target.value)} />
                    </label>
                    {hayFiltros && (
                        <button type="button" className="ai-btn ai-btn--ghost ai-btn--sm" onClick={limpiarFiltros}>Limpiar filtros</button>
                    )}
                    {hayFiltros && !rangoInvalido && (
                        <span className="ai-muted" style={{ fontSize: 13 }}>
                            <strong className="ai-num">{filtered.length}</strong> de {novedades.length} novedades
                            {hayRango ? ` con ${ETIQUETA_CAMPO_RANGO[rangoCampo].toLowerCase()} en el rango` : ''}
                        </span>
                    )}
                    {rangoInvalido && (
                        <span style={{ color: 'var(--danger)', fontSize: 13 }}>La fecha Desde no puede ser posterior a Hasta</span>
                    )}
                </BarraFiltros>

                <div>
                    {loading ? (
                        <CargandoVista />
                    ) : filtered.length === 0 ? (
                        <VistaVacia icono={ClipboardList}>
                            {hayFiltros ? 'Ninguna novedad coincide con los filtros.' : 'No hay novedades. Registra una nueva novedad para empezar.'}
                        </VistaVacia>
                    ) : (
                        <div className="ai-monitor-tabla-wrap" style={{ marginBottom: 12 }}>
                        <table className="ai-monitor-tabla ai-monitor-tabla--simple">
                            <thead>
                                <tr>
                                    <th>Registrada</th>
                                    <th>Empleado</th>
                                    <th>Campaña</th>
                                    <th>Novedad</th>
                                    <th>Inicial</th>
                                    <th>Final</th>
                                    <th>Días</th>
                                    <th>Soportes</th>
                                    <th>Responsable</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                {paginated.map((n) => {
                                    const soportes = Number(n.soportes_cargados) || 0;
                                    const requeridos = Number(n.soportes_requeridos) || 0;
                                    const chip = claseCampania(n.campania_nombre);
                                    return (
                                            <tr key={n.idnovedad_rrhh} className="is-clicable" onClick={() => setDetalle(n)} title="Ver detalle">
                                                <td className="ai-muted ai-num" style={{ whiteSpace: 'nowrap' }}>{fmtRegistro(n.created_at)}</td>
                                                <td className="ai-monitor-nombre">
                                                    <span>
                                                        <AvatarVista />
                                                        <span>
                                                            {nombrePropio(n.empleado_nombre).toUpperCase()}
                                                            <span className="ai-monitor-sub">CC {n.empleado_identificacion}</span>
                                                        </span>
                                                    </span>
                                                </td>
                                                <td>
                                                    {n.campania_nombre ? (
                                                        <span className={`ai-chip${chip ? ` ${chip}` : ''}`}>{primeraMayuscula(n.campania_nombre)}</span>
                                                    ) : <span className="ai-muted">—</span>}
                                                </td>
                                                <td>
                                                    <Pastilla color={colorTipoNovedad(n.tipo_novedad_nombre)} punto>{n.tipo_novedad_nombre}</Pastilla>
                                                    {esVacaciones(n.tipo_novedad_nombre) && (
                                                        <div className="ai-muted" style={{ fontSize: 12, marginTop: 2 }}>{detalleVacaciones(n)}</div>
                                                    )}
                                                    {!!n.accidente_transito && (
                                                        <span style={{ marginLeft: 6 }}><Pastilla color={TONO.peligro} punto>accidente tránsito</Pastilla></span>
                                                    )}
                                                </td>
                                                <td className="ai-muted">{fmtFecha(n.fecha_inicial)}</td>
                                                <td className="ai-muted">{fmtFecha(n.fecha_final)}</td>
                                                <td className="ai-num">{n.total_dias ?? '—'}</td>
                                                <td>
                                                    {/* Con documento del expediente (cargue masivo, 098), que trae los soportes juntos,
                                                        la novedad cuenta como soportada aunque no tenga cada soporte por separado. */}
                                                    {Number(n.documentos_expediente) > 0 ? (
                                                        <Pastilla color={TONO.exito} title="Documento del expediente enlazado a la novedad (incluye los soportes)">
                                                            <FileText size={12} /> Expediente
                                                        </Pastilla>
                                                    ) : (
                                                        <Pastilla color={requeridos === 0 ? TONO.suave : soportes >= requeridos ? TONO.exito : soportes > 0 ? TONO.alerta : TONO.peligro}>
                                                            <FileCheck size={12} /> {requeridos > 0 ? `${soportes}/${requeridos}` : '—'}
                                                        </Pastilla>
                                                    )}
                                                </td>
                                                <td className="ai-muted">{n.responsable_nombre ? nombrePropio(n.responsable_nombre) : '—'}</td>
                                                <td className="ai-td-actions" onClick={(ev) => ev.stopPropagation()}>
                                                    <div className="ai-row-actions">
                                                        <button onClick={() => setDetalle(n)} className="ai-icon-btn" aria-label="Ver detalle" title="Ver detalle">
                                                            <Eye size={16} />
                                                        </button>
                                                        {!soloLectura && !workforce && (
                                                            <>
                                                                <button onClick={() => handleEdit(n)} className="ai-icon-btn" aria-label="Editar">
                                                                    <Edit3 size={16} />
                                                                </button>
                                                                <button onClick={() => handleDelete(n.idnovedad_rrhh)} className="ai-icon-btn ai-icon-btn--danger" aria-label="Eliminar">
                                                                    <Trash2 size={16} />
                                                                </button>
                                                            </>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                        </div>
                    )}

                    <Pagination
                        page={page}
                        totalPages={totalPages}
                        totalItems={filtered.length}
                        pageSize={pageSize}
                        onPageChange={setPage}
                        onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
                        etiqueta="novedades"
                    />
                </div>
            </div>

            {detalle && <NovedadDetalleModal novedad={detalle} onClose={() => setDetalle(null)} sinDocumentos={workforce} />}
            {showCreateForm && (
                <NovedadForm isOpen={showCreateForm} onClose={() => setShowCreateForm(false)} novedad={null} onSuccess={handleFormSuccess} />
            )}
            {showEditForm && selectedNovedad && (
                <NovedadForm isOpen={showEditForm} onClose={() => setShowEditForm(false)} novedad={selectedNovedad} onSuccess={handleFormSuccess} />
            )}
        </div>
    );
};

export default NovedadesRRHH;
