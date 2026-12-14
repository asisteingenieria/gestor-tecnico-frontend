import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Contact, Download, Users, UserCheck, UserX, UserMinus, Building2, Loader2, Eye, X } from 'lucide-react';
import { asistenciaService } from '../../services/api';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';
import { formatearFecha } from '../../utils/fecha';
import SelectorVistaEquipo from './SelectorVistaEquipo';
import Pagination from '../Pagination';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, Pastilla, CargandoVista, VistaVacia, TONO } from '../ui';

// Personal del equipo (backend asistencia.md §115): la información laboral de la gente vigente que cuelga del jefe o
// director, sin datos personales, salario ni documentos. El botón "Personal" descarga el Excel con toda esa
// información laboral de su equipo. Solo para quien gestiona un equipo (/operaciones), como Retiros.

// Ficha laboral de una persona (el ojo de la tabla): los mismos campos del Excel, por secciones. `fecha` = AAAA-MM-DD.
const SECCIONES_FICHA = [
    ['Contrato', [
        ['Fecha de registro', 'registrado_en', 'fecha'], ['Estado', 'estado'], ['Tipo de contrato', 'tipo_contrato'], ['Fecha de ingreso', 'fecha_ingreso', 'fecha'],
        ['Fin del periodo de prueba', 'fecha_fin_periodo_prueba', 'fecha'], ['Fin del contrato', 'fecha_fin_contrato', 'fecha'],
        ['Empresa', 'empresa'], ['Cliente', 'cliente']
    ]],
    ['Puesto', [
        ['Campaña', 'campania'], ['Área', 'area'], ['Cargo', 'cargo'], ['Centro de costo', 'centro_costo'],
        ['Código del centro de costo', 'centro_costo_codigo'], ['Modalidad', 'modalidad'], ['Ciudad donde labora', 'ciudad_trabajo'],
        ['Piso', 'piso'], ['Oleada', 'oleada']
    ]],
    ['Jefaturas', [
        ['Jefe inmediato', 'jefe_inmediato', 'persona'], ['Jefe de área', 'jefe_area', 'persona'],
        ['Director de área', 'director_area', 'persona'], ['Gestor de asistencia', 'gestor_asistencia', 'persona'],
        ['Analista encargado', 'analista_encargado', 'persona']
    ]]
];

// Solo para los retirados (§133): fecha, tipo y día de registro del retiro; sin el motivo.
const SECCION_RETIRO = ['Retiro', [
    ['Fecha de retiro', 'fecha_retiro', 'fecha'], ['Tipo de retiro', 'tipo_retiro'], ['Retiro registrado el', 'retiro_registrado_en', 'fecha']
]];

const valorFicha = (e, campo, tipo) => {
    const v = e[campo];
    if (v === null || v === undefined || v === '') return '—';
    if (tipo === 'fecha') return formatearFecha(v) || '—';
    if (tipo === 'persona') return nombrePropio(v);
    return v;
};

const FichaLaboral = ({ empleado, onClose }) => (
    <div className="ai-overlay ai-scope" onClick={onClose}>
        <div className="ai-modal" onClick={(ev) => ev.stopPropagation()} style={{ maxWidth: 720 }}>
            <div className="ai-modal-head">
                <span className="ai-modal-icon"><Contact size={20} strokeWidth={1.75} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <h2 className="ai-modal-title">{nombrePropio(empleado.nombre)}</h2>
                    <p className="ai-modal-sub">CC {empleado.cedula} · Información laboral{empleado.directo ? ' · Gestión directa' : ''}</p>
                </div>
                <button type="button" className="ai-btn ai-btn--ghost ai-btn--sm" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
            </div>
            <div className="ai-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18, maxHeight: '70vh', overflowY: 'auto' }}>
                {(empleado.retirado ? [SECCION_RETIRO, ...SECCIONES_FICHA] : SECCIONES_FICHA).map(([titulo, campos]) => (
                    <section key={titulo}>
                        <h3 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: 'var(--ink-muted)', margin: '0 0 8px' }}>{titulo}</h3>
                        <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '10px 18px', margin: 0 }}>
                            {campos.map(([etiqueta, campo, tipo]) => (
                                <div key={campo}>
                                    <dt style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{etiqueta}</dt>
                                    <dd style={{ margin: 0, fontWeight: 600, fontSize: 14 }}>{valorFicha(empleado, campo, tipo)}</dd>
                                </div>
                            ))}
                        </dl>
                    </section>
                ))}
            </div>
            <div className="ai-modal-foot">
                <button type="button" className="ai-btn ai-btn--secondary" onClick={onClose}>Cerrar</button>
            </div>
        </div>
    </div>
);

const TAMANOS_PAGINA = [20, 50, 100];

const sinTildes = (s = '') => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function mensajeDeError(err, porDefecto) {
    const data = err?.response?.data;
    if (data instanceof Blob) {
        try { return JSON.parse(await data.text()).message || porDefecto; } catch { /* no era JSON */ }
    }
    return data?.message || porDefecto;
}

const PersonalEquipo = ({ vistaEquipo = false }) => {
    const [empleados, setEmpleados] = useState(null);
    // Retirados que tenía a cargo (§133) y cuál lista se ve: 'activos' (por defecto) o 'retirados'.
    const [retirados, setRetirados] = useState([]);
    const [estado, setEstado] = useState('activos');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [busqueda, setBusqueda] = useState('');
    const [campania, setCampania] = useState('');
    const [centro, setCentro] = useState('');
    // Gestión: '' = todos, 'directa' = los que gestiona (les asigna horario), 'otra' = los que ve en su equipo pero
    // gestiona otra persona (p. ej. otro gestor de asistencia puesto por RRHH).
    const [gestion, setGestion] = useState('');
    const alternarGestion = (valor) => setGestion((actual) => (actual === valor ? '' : valor));
    const [descargando, setDescargando] = useState(false);
    const [errorDescarga, setErrorDescarga] = useState(null);
    const [viendo, setViendo] = useState(null);
    const [pagina, setPagina] = useState(1);
    const [tamanoPagina, setTamanoPagina] = useState(TAMANOS_PAGINA[0]);

    const cargar = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const { data } = await asistenciaService.getPersonalEquipo();
            setEmpleados(data.empleados || []);
            setRetirados(data.retirados || []);
        } catch (err) {
            setEmpleados(null);
            setError(await mensajeDeError(err, 'No se pudo cargar el personal del equipo'));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { cargar(); }, [cargar]);

    // Opciones con cuántas personas tiene cada una: [[valor, cantidad]]. Los centros de costo dependen de la campaña
    // elegida, para no ofrecer una combinación sin nadie (p. ej. HOGAR con un centro de T&T).
    const contar = (lista, campo) => {
        const mapa = new Map();
        lista.forEach((e) => { if (e[campo]) mapa.set(e[campo], (mapa.get(e[campo]) || 0) + 1); });
        return [...mapa.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    };
    const base = useMemo(() => (estado === 'retirados' ? retirados : (empleados ?? [])), [estado, retirados, empleados]);
    const campanias = useMemo(() => contar(base, 'campania'), [base]);
    const centros = useMemo(
        () => contar(base.filter((e) => !campania || e.campania === campania), 'centro_costo'),
        [base, campania]
    );
    const totalCentros = useMemo(() => contar(empleados ?? [], 'centro_costo').length, [empleados]);
    const totalCampanias = useMemo(() => contar(empleados ?? [], 'campania').length, [empleados]);
    // Al cambiar entre activos y retirados, la campaña elegida puede no existir en la otra lista.
    useEffect(() => {
        if (campania && !campanias.some(([c]) => c === campania)) setCampania('');
    }, [campanias, campania]);
    // Si al cambiar de campaña el centro elegido ya no está en ella, se suelta.
    useEffect(() => {
        if (centro && !centros.some(([c]) => c === centro)) setCentro('');
    }, [centros, centro]);

    const filtrados = useMemo(() => {
        const q = sinTildes(busqueda.trim());
        return base.filter((e) =>
            (!campania || e.campania === campania)
            && (!centro || e.centro_costo === centro)
            && (!gestion || (gestion === 'directa' ? e.directo : !e.directo))
            && (!q || [e.nombre, e.cedula, e.cargo, e.jefe_inmediato].some((v) => sinTildes(v).includes(q)))
        );
    }, [base, busqueda, campania, centro, gestion]);

    // Paginada (20 por página por defecto): al cambiar un filtro o el tamaño vuelve a la primera.
    useEffect(() => { setPagina(1); }, [busqueda, campania, centro, gestion, tamanoPagina, estado]);
    const totalPaginas = Math.max(1, Math.ceil(filtrados.length / tamanoPagina));
    const paginaSegura = Math.min(pagina, totalPaginas);
    const visibles = filtrados.slice((paginaSegura - 1) * tamanoPagina, paginaSegura * tamanoPagina);

    const resumen = useMemo(() => ({
        total: (empleados ?? []).length,
        directos: (empleados ?? []).filter((e) => e.directo).length,
        otros: (empleados ?? []).filter((e) => !e.directo).length,
        retirados: retirados.length,
        campanias: totalCampanias,
        centros: totalCentros
    }), [empleados, retirados, totalCampanias, totalCentros]);
    const verRetirados = estado === 'retirados';

    const descargar = async () => {
        setErrorDescarga(null);
        setDescargando(true);
        try {
            const response = await asistenciaService.descargarPersonalEquipo();
            const disposicion = response.headers?.['content-disposition'] || '';
            const nombre = disposicion.match(/filename="?([^"]+)"?/)?.[1] || 'personal_equipo.xlsx';
            const url = URL.createObjectURL(response.data);
            const a = document.createElement('a');
            a.href = url;
            a.download = nombre;
            a.click();
            URL.revokeObjectURL(url);
        } catch (err) {
            setErrorDescarga(await mensajeDeError(err, 'No se pudo descargar el Excel de personal'));
        } finally {
            setDescargando(false);
        }
    };

    return (
        <div className="ai-content">
            <EncabezadoVista
                icono={Contact}
                titulo="Personal del equipo"
                subtitulo="Información laboral de tu gente, activa y retirada: campaña, cargo, centro de costo, contrato y jefes. Sin datos personales ni documentos"
            >
                {vistaEquipo && <SelectorVistaEquipo />}
                <button type="button" className="ai-monitor-btn" onClick={descargar} disabled={descargando || !empleados?.length}
                    title="Excel con la información laboral de tu equipo: hoja Activos y hoja Retiros">
                    {descargando ? <Loader2 size={15} strokeWidth={2} className="animate-spin" /> : <Download size={15} strokeWidth={2} />}
                    {descargando ? 'Descargando…' : 'Personal'}
                </button>
            </EncabezadoVista>

            {errorDescarga && <VistaVacia error>{errorDescarga}</VistaVacia>}

            {loading ? (
                <CargandoVista />
            ) : !empleados ? (
                <VistaVacia error>{error}</VistaVacia>
            ) : (
                <>
                    <Mosaicos>
                        <Mosaico color={TONO.info} icono={Users} valor={resumen.total} label="Activos"
                            activo={!verRetirados} onClick={() => setEstado('activos')} />
                        <Mosaico color={resumen.retirados ? TONO.peligro : TONO.suave} icono={UserMinus} valor={resumen.retirados} label="Retirados a cargo"
                            activo={verRetirados} onClick={() => setEstado(verRetirados ? 'activos' : 'retirados')} />
                        {!verRetirados && <Mosaico color={TONO.exito} icono={UserCheck} valor={resumen.directos} label="Gestión directa"
                            activo={gestion === 'directa'} onClick={() => alternarGestion('directa')} />}
                        {!verRetirados && <Mosaico color={TONO.alerta} icono={UserX} valor={resumen.otros} label="Sin gestión directa"
                            activo={gestion === 'otra'} onClick={() => alternarGestion('otra')} />}
                        <Mosaico color={TONO.acento} icono={Building2} valor={resumen.campanias} label="Campañas" />
                        <Mosaico color={TONO.suave} icono={Building2} valor={resumen.centros} label="Centros de costo" />
                    </Mosaicos>

                    <BarraFiltros>
                        <CampoBusqueda value={busqueda} onChange={setBusqueda} />
                        <select className="ai-input ai-monitor-select" value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado"
                            title="Retirados: quienes tenías a cargo (tú o alguien de tu equipo) cuando se retiraron">
                            <option value="activos">Activos ({resumen.total})</option>
                            <option value="retirados">Retirados ({resumen.retirados})</option>
                        </select>
                        <select className="ai-input ai-monitor-select" value={campania} onChange={(e) => setCampania(e.target.value)} aria-label="Campaña">
                            <option value="">Todas las campañas</option>
                            {campanias.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
                        </select>
                        <select className="ai-input ai-monitor-select" value={centro} onChange={(e) => setCentro(e.target.value)} aria-label="Centro de costo">
                            <option value="">Todos los centros de costo</option>
                            {centros.map(([c, n]) => <option key={c} value={c}>{c} ({n})</option>)}
                        </select>
                        <select className="ai-input ai-monitor-select" value={gestion} onChange={(e) => setGestion(e.target.value)} aria-label="Gestión"
                            title="Gestión directa: les asignas horario. Sin gestión directa: están en tu equipo, pero los gestiona otra persona">
                            <option value="">Toda la gestión</option>
                            <option value="directa">Gestión directa</option>
                            <option value="otra">Sin gestión directa</option>
                        </select>
                    </BarraFiltros>

                    {filtrados.length === 0 ? (
                        <VistaVacia icono={Contact}>
                            {base.length === 0
                                ? (verRetirados ? 'No hay retirados que hayas tenido a cargo.' : 'No tienes personal vigente a cargo.')
                                : 'Nadie coincide con los filtros.'}
                        </VistaVacia>
                    ) : (
                        <div className="ai-monitor-tabla-wrap">
                            <table className="ai-monitor-tabla ai-monitor-tabla--simple">
                                <thead>
                                    <tr>
                                        {verRetirados
                                            ? <th title="Fecha del retiro; la lista va del más reciente al más antiguo">Retiro</th>
                                            : <th title="Día en que se creó la ficha en el sistema; la lista va del más reciente al más antiguo">Registro</th>}
                                        <th>Empleado</th>
                                        <th>Campaña · C. costo</th>
                                        <th>Cargo · Área</th>
                                        <th>Jefe inmediato · Jefe de área</th>
                                        <th>Ingreso</th>
                                        <th>Contrato · Modalidad</th>
                                        <th>Estado</th>
                                        <th style={{ width: 48 }} aria-label="Ver"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visibles.map((e) => (
                                        <tr key={e.id}>
                                            {verRetirados ? (
                                                <td style={{ fontSize: 13 }}>
                                                    <div className="ai-num" style={{ whiteSpace: 'nowrap' }}>{formatearFecha(e.fecha_retiro) || '—'}</div>
                                                    {e.tipo_retiro && <span className="ai-monitor-sub">{primeraMayuscula(e.tipo_retiro)}</span>}
                                                </td>
                                            ) : (
                                                <td className="ai-num" style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{formatearFecha(e.registrado_en) || '—'}</td>
                                            )}
                                            <td>
                                                <div style={{ fontWeight: 700 }}>{nombrePropio(e.nombre)}</div>
                                                <span className="ai-monitor-sub">CC {e.cedula}{e.directo ? ' · Gestión directa' : ''}</span>
                                            </td>
                                            <td className="ai-muted" style={{ fontSize: 12 }}>
                                                {[e.campania, e.centro_costo].filter(Boolean).join(' · ') || '—'}
                                            </td>
                                            <td className="ai-muted" style={{ fontSize: 12 }}>
                                                {[e.cargo, e.area].filter(Boolean).map(primeraMayuscula).join(' · ') || '—'}
                                            </td>
                                            <td className="ai-muted" style={{ fontSize: 12 }}>
                                                {nombrePropio(e.jefe_inmediato || '') || '—'}
                                                {e.jefe_area && <span className="ai-monitor-sub">{nombrePropio(e.jefe_area)}</span>}
                                            </td>
                                            <td className="ai-num" style={{ whiteSpace: 'nowrap', fontSize: 13 }}>{formatearFecha(e.fecha_ingreso) || '—'}</td>
                                            <td className="ai-muted" style={{ fontSize: 12 }}>
                                                {[e.tipo_contrato, e.modalidad].filter(Boolean).map(primeraMayuscula).join(' · ') || '—'}
                                            </td>
                                            <td><Pastilla color={e.retirado ? TONO.peligro : e.estado === 'Activo' ? TONO.exito : TONO.info} punto>{e.estado}</Pastilla></td>
                                            <td>
                                                <button type="button" className="ai-btn ai-btn--ghost ai-btn--sm" onClick={() => setViendo(e)}
                                                    title="Ver toda la información laboral" aria-label={`Ver la información laboral de ${nombrePropio(e.nombre)}`}>
                                                    <Eye size={16} strokeWidth={1.75} />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <Pagination
                                page={paginaSegura}
                                totalPages={totalPaginas}
                                totalItems={filtrados.length}
                                pageSize={tamanoPagina}
                                onPageChange={setPagina}
                                onPageSizeChange={setTamanoPagina}
                                pageSizeOptions={TAMANOS_PAGINA}
                                etiqueta="personas"
                            />
                        </div>
                    )}
                </>
            )}

            {viendo && <FichaLaboral empleado={viendo} onClose={() => setViendo(null)} />}
        </div>
    );
};

export default PersonalEquipo;
