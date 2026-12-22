import React, { useEffect, useState } from 'react';
import api, { contratacionHydraService, novedadRrhhService, traspasoService, userCompanyService } from '../services/api';
import DocumentosHydra from './contratacionHydra/DocumentosHydra';
import DocumentosEmpleado from './DocumentosEmpleado';
import ExpedienteEmpleado from './ExpedienteEmpleado';
import { formatearFecha } from '../utils/fecha';
import { useAuth } from '../context/AuthContext';
import { nombrePropio, iniciales, formatearTelefono, primeraMayuscula } from '../utils/formatoRRHH';
import {
    X, CreditCard, Mail, Phone, Briefcase, Wallet, Package, MapPin,
    HeartPulse, Landmark, UserPlus2, Syringe, Shirt, KeyRound,
    ArrowLeftRight, Edit3, Loader2, AlertCircle, Calendar, User, Users, Droplet, FileText, UserX, Ban, Undo2
} from 'lucide-react';

const formatMoneda = (valor) => {
    if (valor === null || valor === undefined || valor === '') return null;
    const numero = Number(valor);
    return isNaN(numero) ? null : numero.toLocaleString('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
};

const nombreDe = (lista, id, render) => {
    if (!id || !Array.isArray(lista)) return null;
    const item = lista.find(o => String(o.id) === String(id));
    if (!item) return null;
    return render ? render(item) : item.nombre;
};

const Dl = ({ icon: Icon, etiqueta, valor }) => {
    if (!valor) return null;
    return (
        <div className="ai-dl" style={{ marginBottom: 14 }}>
            <Icon className="ai-ic" size={16} strokeWidth={1.75} />
            <div>
                <dt>{etiqueta}</dt>
                <dd>{valor}</dd>
            </div>
        </div>
    );
};

const Overline = ({ children }) => (
    <p className="ai-overline" style={{ margin: '18px 0 10px' }}>{children}</p>
);

// Estados del historial de cambios de coordinador (backend asistencia.md §135).
const ESTADO_CAMBIO_COORDINADOR = { aplicado: 'Aplicado', programado: 'Programado', cancelado: 'Cancelado', descartado: 'No se aplicó' };

const TAB_DOCUMENTOS = 'Documentos';
// Documentos: el expediente por carpetas (097), los dos PDF del empleado (088) y, si llegó de Hydra,
// los de contratación (087).
const TABS = ['Información', 'Activos', 'Novedades', 'Historial', TAB_DOCUMENTOS];
// En solo lectura (admin, Hanny) no se muestran Novedades ni Historial: son submódulos cerrados al
// admin en el backend (verificarGestionRRHH) y quedan fuera de su alcance (empleados + documentos).
const TABS_SOLO_LECTURA = ['Información', 'Activos', TAB_DOCUMENTOS];

// `tabInicial`: con qué pestaña abre (al crear un empleado se abre en Documentos para cargarlos).
// `soloLectura`: el admin solo consulta — sin editar, retirar, traspasar ni gestionar documentos.
// `onInhabilitado`: después de inhabilitar (backend recursoshumanos §80), para que la lista recargue el estado.
const EmpleadoDrawer = ({ isOpen, onClose, empleadoId, onEditar, onRetiro, onTraspaso, onInhabilitado, tabInicial = 'Información', onDocumentosCambio, soloLectura = false }) => {
    const [tab, setTab] = useState(tabInicial);
    const [empleado, setEmpleado] = useState(null);
    const [catalogos, setCatalogos] = useState(null);
    const [activos, setActivos] = useState([]);
    const [novedades, setNovedades] = useState(null);
    const [traspasos, setTraspasos] = useState(null);
    const [retiro, setRetiro] = useState(null);
    // Historial de jefe inmediato: cambios de coordinador que hizo el jefe desde Equipo (backend asistencia.md §135).
    const [cambiosCoordinador, setCambiosCoordinador] = useState([]);
    const [documentosHydra, setDocumentosHydra] = useState(null);
    const [documentos, setDocumentos] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    // Inhabilitar (§80): confirmación en el mismo pie del detalle, sin diálogo del navegador.
    const [confirmarInhabilitar, setConfirmarInhabilitar] = useState(false);
    const [inhabilitando, setInhabilitando] = useState(false);
    const [avisoInhabilitar, setAvisoInhabilitar] = useState(null);
    // Quitar el inhabilitado por error (§82): solo financiera, como reactivar un retiro.
    const { isFinanciera } = useAuth();
    const [confirmarQuitar, setConfirmarQuitar] = useState(false);

    useEffect(() => {
        if (!isOpen || !empleadoId) return;
        setTab(tabInicial);
        setConfirmarInhabilitar(false);
        setConfirmarQuitar(false);
        setAvisoInhabilitar(null);
        let cancelado = false;

        const cargar = async () => {
            try {
                setLoading(true);
                setError('');
                const [empRes, catRes, actRes, retiroRes, docsRes, documentosRes, cambiosRes] = await Promise.all([
                    api.get(`/users-company/${empleadoId}`),
                    api.get('/users-company/catalogos'),
                    api.get(`/users-company/${empleadoId}/activos`),
                    userCompanyService.getRetiro(empleadoId).catch(() => ({ data: { retiro: null } })),
                    // Exclusivo de RRHH/financiera: para otros roles responde 403 y la pestaña no aparece.
                    contratacionHydraService.getDocumentosEmpleado(empleadoId).catch(() => ({ data: null })),
                    userCompanyService.getDocumentos(empleadoId).catch(() => ({ data: { documentos: null } })),
                    userCompanyService.getCambiosCoordinador(empleadoId).catch(() => ({ data: { historial: [] } }))
                ]);
                if (cancelado) return;
                setEmpleado(empRes.data.empleado);
                setCatalogos(catRes.data.catalogos);
                setActivos(actRes.data.activos || []);
                setRetiro(retiroRes.data.retiro || null);
                setCambiosCoordinador(cambiosRes.data.historial || []);
                setDocumentosHydra(docsRes.data?.desde_hydra ? docsRes.data : null);
                setDocumentos(documentosRes.data.documentos || null);

                const contratoId = empRes.data.empleado?.contrato?.idcontrato;
                if (soloLectura) {
                    // El admin no consulta novedades ni traspasos (403 en el backend); se omiten.
                    setNovedades([]);
                    setTraspasos([]);
                } else if (contratoId) {
                    const [novRes, trasRes] = await Promise.all([
                        novedadRrhhService.getAll({ contrato_id: contratoId }).catch(() => ({ data: { novedades: [] } })),
                        traspasoService.getAll({ contrato_id: contratoId }).catch(() => ({ data: { traspasos: [] } }))
                    ]);
                    if (cancelado) return;
                    setNovedades(novRes.data.novedades || []);
                    setTraspasos(trasRes.data.traspasos || []);
                } else {
                    setNovedades([]);
                    setTraspasos([]);
                }
            } catch (err) {
                if (cancelado) return;
                console.error('Error al cargar el detalle del empleado:', err);
                setError('No se pudo cargar la información del empleado');
            } finally {
                if (!cancelado) setLoading(false);
            }
        };

        cargar();
        return () => { cancelado = true; };
    }, [isOpen, empleadoId, tabInicial, soloLectura]);

    useEffect(() => {
        if (!isOpen) return;
        const cerrarConEscape = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', cerrarConEscape);
        return () => window.removeEventListener('keydown', cerrarConEscape);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const contrato = empleado?.contrato || null;
    const salario = empleado?.salario_actual || null;
    const segSocial = empleado?.seguridad_social || {};
    const cuenta = empleado?.cuenta_bancaria || null;
    const direccion = empleado?.direccion || null;
    const contacto = empleado?.contacto_emergencia || null;
    const vacunacion = empleado?.vacunacion || null;
    const dotaciones = empleado?.dotaciones || [];
    const recursosAsignados = empleado?.recursos_asignados || [];
    const cat = catalogos || {};

    const estado = empleado?.estado_contrato_nombre;
    const estadoClase = estado === 'activo' ? 'ai-badge--success' : ['retirado', 'inactivo', 'inhabilitado'].includes(estado) ? 'ai-badge--danger' : 'ai-badge--warning';
    // Inhabilitado (§80): próximo a retirarse. Su ficha no se edita ni se traspasa: solo se registra su retiro.
    const inhabilitado = estado === 'inhabilitado';
    // Retirado (§81): solo consulta. No se edita ni se suben documentos; financiera lo reactiva desde "Ver retiro".
    const retirado = ['retirado', 'inactivo'].includes(estado);
    const MSG_RETIRADO = 'Empleado retirado: su información solo se puede consultar';
    const puedeTraspasar = !!contrato?.idcontrato && !['retirado', 'inactivo', 'inhabilitado'].includes(estado);
    const puedeInhabilitar = !!contrato?.idcontrato && !retiro && !['retirado', 'inactivo', 'inhabilitado'].includes(estado);
    const MSG_INHABILITADO = 'Empleado inhabilitado: solo se puede registrar su retiro';
    const inhabilitar = async () => {
        setInhabilitando(true);
        setAvisoInhabilitar(null);
        try {
            const { data } = await userCompanyService.inhabilitar(empleadoId);
            const { data: actualizado } = await api.get(`/users-company/${empleadoId}`);
            setEmpleado(actualizado.empleado);
            setConfirmarInhabilitar(false);
            setAvisoInhabilitar({ tipo: 'ok', texto: data?.message || 'Empleado inhabilitado' });
            onInhabilitado?.();
        } catch (err) {
            setAvisoInhabilitar({ tipo: 'error', texto: err.response?.data?.message || 'No se pudo inhabilitar al empleado' });
        } finally {
            setInhabilitando(false);
        }
    };
    const quitarInhabilitado = async () => {
        setInhabilitando(true);
        setAvisoInhabilitar(null);
        try {
            const { data } = await userCompanyService.quitarInhabilitado(empleadoId);
            const { data: actualizado } = await api.get(`/users-company/${empleadoId}`);
            setEmpleado(actualizado.empleado);
            setConfirmarQuitar(false);
            setAvisoInhabilitar({ tipo: 'ok', texto: data?.message || 'Se quitó el inhabilitado' });
            onInhabilitado?.();
        } catch (err) {
            setAvisoInhabilitar({ tipo: 'error', texto: err.response?.data?.message || 'No se pudo quitar el inhabilitado' });
        } finally {
            setInhabilitando(false);
        }
    };
    // Un documento está si se cargó su PDF o si su carpeta del expediente (2.DOCUMENTOS / 3.CONTRATO) tiene
    // archivos (`completo`, del backend). El aviso nombra los que faltan; si no falta ninguno, no sale.
    const documentosFaltantes = (documentos || []).filter(d => !(d.completo ?? d.cargado)).map(d => d.nombre);
    const recargarDocumentos = () => {
        userCompanyService.getDocumentos(empleadoId)
            .then(({ data }) => setDocumentos(data.documentos || null))
            .catch(() => {});
        onDocumentosCambio?.();
    };

    return (
        <div className="ai-overlay ai-scope" style={{ position: 'fixed', inset: 0, zIndex: 50, justifyContent: 'flex-end', padding: 0 }} onClick={onClose}>
            {/* Con la pestaña Documentos son 5: el ancho de 420px no alcanza (se cortaba la última). */}
            <div className="ai-drawer" style={{ width: 'min(520px, 100vw)' }} onClick={(e) => e.stopPropagation()}>
                <div className="ai-drawer-hero">
                    <button className="ai-icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} strokeWidth={1.75} /></button>
                    <span className="ai-avatar">{iniciales(empleado?.nombre_completo || '')}</span>
                    <h2 style={{ font: '600 18px var(--font-display)', color: '#fff', margin: '12px 0 2px' }}>
                        {empleado ? nombrePropio(empleado.nombre_completo) : 'Cargando…'}
                    </h2>
                    {empleado?.cargo_nombre && <p style={{ margin: 0, color: 'rgba(255,255,255,.85)', fontSize: 14 }}>{primeraMayuscula(empleado.cargo_nombre)}</p>}
                    <div className="ai-row" style={{ marginTop: 10 }}>
                        {empleado?.campania_nombre && <span className="ai-chip" style={{ background: 'rgba(255,255,255,.16)', color: '#fff' }}>{empleado.campania_nombre}</span>}
                        {estado && <span className={`ai-badge ${estadoClase}`} style={{ background: '#fff' }}><span className="ai-dot" />{primeraMayuscula(estado)}</span>}
                        {documentosFaltantes.length > 0 && (
                            <button type="button" className="ai-badge ai-badge--warning" style={{ background: '#fff', border: 0, cursor: 'pointer', height: 'auto', whiteSpace: 'normal', textAlign: 'left' }} onClick={() => setTab(TAB_DOCUMENTOS)}>
                                <span className="ai-dot" />{documentosFaltantes.length === 1 ? 'Falta' : 'Faltan'}: {documentosFaltantes.join(' y ')}
                            </button>
                        )}
                    </div>
                </div>

                <div className="ai-tabs">
                    {(soloLectura ? TABS_SOLO_LECTURA : TABS).map(t => (
                        <button key={t} type="button" className={`ai-tab${tab === t ? ' is-active' : ''}`} onClick={() => setTab(t)} style={{ background: 'transparent', border: 0, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                            {t}
                            {t === 'Activos' && <span className="ai-count">{activos.length}</span>}
                        </button>
                    ))}
                </div>

                <div style={{ flex: 1, overflowY: 'auto', padding: '18px 24px' }}>
                    {loading ? (
                        <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
                            <Loader2 size={28} strokeWidth={1.75} className="animate-spin" style={{ color: 'var(--primary)' }} />
                        </div>
                    ) : error ? (
                        <div style={{ textAlign: 'center', padding: 40 }}>
                            <AlertCircle size={32} strokeWidth={1.75} style={{ color: 'var(--danger)', margin: '0 auto 8px' }} />
                            <p style={{ color: 'var(--ink)', fontSize: 14 }}>{error}</p>
                        </div>
                    ) : tab === 'Información' ? (
                        <div>
                            {retirado && (
                                <div className="ai-row" style={{ gap: 10, alignItems: 'flex-start', padding: '10px 12px', marginBottom: 4, borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'var(--surface-2, #f1f4f9)', fontSize: 13 }}>
                                    <UserX size={18} strokeWidth={1.75} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 1 }} />
                                    <div><strong>Retirado.</strong> Su información y sus documentos solo se consultan: no se editan.</div>
                                </div>
                            )}
                            {inhabilitado && (
                                <div className="ai-row" style={{ gap: 10, alignItems: 'flex-start', padding: '10px 12px', marginBottom: 4, borderRadius: 'var(--radius-md)', border: '1px solid var(--danger)', background: 'color-mix(in srgb, var(--danger) 8%, transparent)', fontSize: 13 }}>
                                    <Ban size={18} strokeWidth={1.75} style={{ color: 'var(--danger)', flexShrink: 0, marginTop: 1 }} />
                                    <div>
                                        <strong>Inhabilitado{contrato?.inhabilitado_en ? ` desde el ${new Date(contrato.inhabilitado_en).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}` : ''}.</strong>{' '}
                                        Pendiente por paz y salvo. Su ficha ya no se edita: registra su retiro para pasarlo a retirado.
                                        {!soloLectura && isFinanciera && (
                                            <div style={{ marginTop: 8 }}>
                                                {!confirmarQuitar ? (
                                                    <button type="button" className="ai-btn ai-btn--secondary" onClick={() => { setAvisoInhabilitar(null); setConfirmarQuitar(true); }}
                                                        title="Si se inhabilitó por error: vuelve al estado que tenía y se avisa a sus jefes">
                                                        <Undo2 size={16} strokeWidth={1.75} /> Quitar inhabilitado
                                                    </button>
                                                ) : (
                                                    <div>
                                                        <div style={{ marginBottom: 6 }}>¿Quitar el inhabilitado? Vuelve al estado que tenía y a su coordinador, jefe y director les llega que se canceló el paz y salvo.</div>
                                                        <div className="ai-row" style={{ gap: 8 }}>
                                                            <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setConfirmarQuitar(false)} disabled={inhabilitando}>Cancelar</button>
                                                            <button type="button" className="ai-btn ai-btn--primary" onClick={quitarInhabilitado} disabled={inhabilitando}>
                                                                {inhabilitando ? <Loader2 size={16} className="animate-spin" /> : <Undo2 size={16} strokeWidth={1.75} />}
                                                                Sí, quitar
                                                            </button>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                            <Overline>Datos personales</Overline>
                            <Dl icon={CreditCard} etiqueta="Identificación" valor={`${empleado.tipo_identificacion_codigo || ''} ${empleado.numero_identificacion}`.trim()} />
                            {empleado.numero_identificacion_secundaria && (
                                <Dl icon={CreditCard} etiqueta="Identificación secundaria" valor={empleado.numero_identificacion_secundaria} />
                            )}
                            <Dl icon={CreditCard} etiqueta="RUT" valor={empleado.rut} />
                            <Dl icon={CreditCard} etiqueta="Libreta militar" valor={empleado.libreta_militar_numero} />
                            <Dl icon={FileText} etiqueta="Declarante de renta" valor={empleado.declarante_renta ? 'Sí' : null} />
                            <Dl icon={Calendar} etiqueta="Fecha de nacimiento" valor={formatearFecha(empleado.fecha_nacimiento)} />
                            <Dl icon={User} etiqueta="Género" valor={empleado.genero_nombre} />
                            <Dl icon={HeartPulse} etiqueta="Estado civil" valor={empleado.estado_civil_nombre} />
                            <Dl icon={Droplet} etiqueta="Grupo sanguíneo" valor={empleado.grupo_sanguineo_nombre} />
                            <Dl icon={Users} etiqueta="Número de hijos" valor={empleado.numero_hijos != null ? String(empleado.numero_hijos) : null} />
                            <Dl icon={MapPin} etiqueta="Ciudad de nacimiento" valor={empleado.ciudad_nacimiento_nombre} />
                            <Dl icon={MapPin} etiqueta="Ciudad de expedición" valor={empleado.ciudad_expedicion_nombre} />
                            <Dl icon={Calendar} etiqueta="Fecha de expedición" valor={formatearFecha(empleado.fecha_expedicion)} />
                            <Dl icon={KeyRound} etiqueta="Usuario SSFF" valor={empleado.usuario_ssff} />
                            <Dl icon={Mail} etiqueta="Correo" valor={empleado.email} />
                            <Dl icon={Phone} etiqueta="Teléfono" valor={empleado.telefono ? formatearTelefono(empleado.telefono) : null} />

                            {direccion && (
                                <>
                                    <Overline>Dirección</Overline>
                                    <Dl icon={MapPin} etiqueta={nombreDe(cat.tipos_direccion, direccion.tipo_direccion_idtipo_direccion) || 'Dirección'} valor={[direccion.direccion, direccion.barrio, nombreDe(cat.ciudades, direccion.ciudad_idciudad)].filter(Boolean).join(' · ') || null} />
                                    <Dl icon={MapPin} etiqueta="Zona" valor={nombreDe(cat.zonas_direccion, direccion.zona_direccion_id)} />
                                    <Dl icon={MapPin} etiqueta="Tipo de vivienda" valor={nombreDe(cat.tipos_vivienda, direccion.tipo_vivienda_id)} />
                                </>
                            )}

                            <Overline>Laboral</Overline>
                            <Dl icon={Briefcase} etiqueta="Campaña · Cargo" valor={[empleado.campania_nombre, empleado.cargo_nombre ? primeraMayuscula(empleado.cargo_nombre) : null].filter(Boolean).join(' · ') || null} />
                            <Dl icon={Briefcase} etiqueta="Cargo en SSFF" valor={contrato?.cargo_ssff} />
                            <Dl icon={Briefcase} etiqueta="Área · Centro de costo" valor={[nombreDe(cat.areas, contrato?.area_idarea), nombreDe(cat.centros_costo, contrato?.centro_costo_idcentro_costo, o => `${o.codigo} - ${o.nombre}`)].filter(Boolean).join(' · ') || null} />
                            <Dl icon={Briefcase} etiqueta="Modalidad · Oleada" valor={[nombreDe(cat.modalidades, contrato?.modalidad_idmodalidad), nombreDe(cat.oleadas, contrato?.oleada_idoleada)].filter(Boolean).join(' · ') || null} />
                            <Dl icon={MapPin} etiqueta="Sede · Piso" valor={[nombreDe(cat.ciudades, contrato?.ciudad_idciudad), contrato?.piso].filter(Boolean).join(' · ') || null} />
                            <Dl icon={Briefcase} etiqueta="Ingreso · Contrato" valor={contrato?.fecha_ingreso ? `${formatearFecha(contrato.fecha_ingreso)} · ${nombreDe(cat.tipos_contrato, contrato?.tipo_contrato_idtipo_contrato) || ''}`.trim() : null} />
                            <Dl icon={Calendar} etiqueta="Fin periodo de prueba" valor={formatearFecha(contrato?.fecha_fin_periodo_prueba)} />
                            <Dl icon={Calendar} etiqueta="Fin de contrato" valor={formatearFecha(contrato?.fecha_fin_contrato)} />
                            <Dl icon={UserPlus2} etiqueta="Jefe inmediato" valor={nombreDe(cat.empleados, contrato?.jefe_inmediato_id, o => o.nombre_completo)} />
                            <Dl icon={UserPlus2} etiqueta="Jefe de área" valor={nombreDe(cat.empleados, contrato?.jefe_area_id, o => o.nombre_completo)} />
                            <Dl icon={UserPlus2} etiqueta="Director de área" valor={nombreDe(cat.empleados, contrato?.director_area_id, o => o.nombre_completo)} />
                            <Dl icon={UserPlus2} etiqueta="Analista encargado" valor={nombreDe(cat.empleados, contrato?.analista_encargado_id, o => o.nombre_completo)} />
                            <Dl icon={Calendar} etiqueta="Certificación laboral y cesantías" valor={formatearFecha(contrato?.fecha_entrega_certificacion_laboral)} />
                            <Dl icon={Briefcase} etiqueta="Empresa" valor={nombreDe(cat.empresas, contrato?.empresa_id)} />
                            <Dl icon={Briefcase} etiqueta="Clase · Periodo de pago" valor={[nombreDe(cat.clases_contrato, contrato?.clase_contrato_id), nombreDe(cat.periodos_pago, contrato?.periodo_pago_id)].filter(Boolean).join(' · ') || null} />
                            <Dl icon={FileText} etiqueta="Clasificación Dian" valor={nombreDe(cat.clasificaciones_dian, contrato?.clasificacion_dian_id)} />
                            <Dl icon={FileText} etiqueta="Tipo Sena" valor={nombreDe(cat.tipos_sena, contrato?.tipo_sena_id)} />
                            <Dl icon={FileText} etiqueta="Cotizante" valor={[nombreDe(cat.tipos_cotizante, contrato?.tipo_cotizante_id), nombreDe(cat.subtipos_cotizante, contrato?.subtipo_cotizante_id)].filter(Boolean).join(' · ') || null} />
                            <Dl icon={Shirt} etiqueta="Dotación" valor={contrato && contrato.aplica_dotacion !== undefined ? (contrato.aplica_dotacion ? 'Aplica' : 'No aplica') : null} />
                            <Dl icon={FileText} etiqueta="Observaciones" valor={contrato?.observaciones} />

                            <Overline>Salario</Overline>
                            <Dl icon={Wallet} etiqueta="Salario básico" valor={formatMoneda(salario?.salario)} />
                            <Dl icon={Wallet} etiqueta="Bono no prestacional" valor={formatMoneda(salario?.bono_no_prestacional)} />
                            <Dl icon={Wallet} etiqueta="Bono cafetería" valor={formatMoneda(salario?.bono_cafeteria)} />

                            {(segSocial.eps_id || segSocial.arl_id || segSocial.afp_id || segSocial.cesantias_id || segSocial.caja_id) && (
                                <>
                                    <Overline>Seguridad social</Overline>
                                    <Dl icon={HeartPulse} etiqueta="EPS" valor={[nombreDe(cat.entidades_eps, segSocial.eps_id), formatearFecha(segSocial.eps_fecha_afiliacion)].filter(Boolean).join(' · ') || null} />
                                    <Dl icon={HeartPulse} etiqueta="ARL" valor={[nombreDe(cat.entidades_arl, segSocial.arl_id), segSocial.tarifa_arl ? `${segSocial.tarifa_arl}%` : null, formatearFecha(segSocial.arl_fecha_afiliacion)].filter(Boolean).join(' · ') || null} />
                                    <Dl icon={HeartPulse} etiqueta="AFP" valor={[nombreDe(cat.entidades_afp, segSocial.afp_id), formatearFecha(segSocial.afp_fecha_afiliacion)].filter(Boolean).join(' · ') || null} />
                                    <Dl icon={HeartPulse} etiqueta="Cesantías" valor={[nombreDe(cat.entidades_cesantias, segSocial.cesantias_id), formatearFecha(segSocial.cesantias_fecha_afiliacion)].filter(Boolean).join(' · ') || null} />
                                    <Dl icon={HeartPulse} etiqueta="Caja de compensación" valor={[nombreDe(cat.entidades_caja, segSocial.caja_id), formatearFecha(segSocial.caja_fecha_afiliacion)].filter(Boolean).join(' · ') || null} />
                                </>
                            )}

                            {cuenta && (
                                <>
                                    <Overline>Cuenta bancaria</Overline>
                                    <Dl icon={Landmark} etiqueta={nombreDe(cat.bancos, cuenta.banco_idbanco) || 'Banco'} valor={cuenta.numero_cuenta} />
                                    <Dl icon={Landmark} etiqueta="Tipo de cuenta" valor={nombreDe(cat.tipos_cuenta, cuenta.tipo_cuenta_idtipo_cuenta)} />
                                </>
                            )}

                            {contacto && (
                                <>
                                    <Overline>Contacto de emergencia</Overline>
                                    <Dl icon={Phone} etiqueta={`${contacto.nombre} (${nombreDe(cat.parentescos, contacto.parentesco_idparentesco) || '—'})`} valor={contacto.telefono} />
                                </>
                            )}

                            {vacunacion && (
                                <>
                                    <Overline>Vacunación COVID-19</Overline>
                                    <Dl icon={Syringe} etiqueta={vacunacion.tipo_vacuna_nombre || 'Vacunado'} valor={[formatearFecha(vacunacion.primera_dosis_fecha), formatearFecha(vacunacion.segunda_dosis_fecha)].filter(Boolean).join(' · ') || '—'} />
                                </>
                            )}

                            {dotaciones.length > 0 && (
                                <>
                                    <Overline>Dotación</Overline>
                                    {dotaciones.map(d => (
                                        <Dl
                                            key={d.iddotacion}
                                            icon={Shirt}
                                            etiqueta={formatearFecha(d.fecha_entrega) || 'Entrega sin fecha'}
                                            valor={[d.talla_camisa && `Camisa ${d.talla_camisa}`, d.talla_pantalon && `Pantalón ${d.talla_pantalon}`, d.talla_calzado && `Calzado ${d.talla_calzado}`, d.observaciones].filter(Boolean).join(' · ') || '—'}
                                        />
                                    ))}
                                </>
                            )}

                            {recursosAsignados.length > 0 && (
                                <>
                                    <Overline>Recursos asignados</Overline>
                                    {recursosAsignados.map(r => (
                                        <Dl
                                            key={r.idasignacion_recurso}
                                            icon={KeyRound}
                                            etiqueta={primeraMayuscula(r.tipo_recurso_nombre)}
                                            valor={[r.identificador, formatearFecha(r.fecha_entrega)].filter(Boolean).join(' · ') || 'Entregado'}
                                        />
                                    ))}
                                </>
                            )}

                            {cambiosCoordinador.length > 0 && (
                                <>
                                    <Overline>Cambios de coordinador</Overline>
                                    {cambiosCoordinador.map(c => (
                                        <Dl
                                            key={c.id}
                                            icon={UserPlus2}
                                            etiqueta={`${formatearFecha(c.fecha_efectiva)} · ${ESTADO_CAMBIO_COORDINADOR[c.estado] || c.estado}`}
                                            valor={[
                                                `${c.jefe_anterior ? nombrePropio(c.jefe_anterior) : 'Sin jefe inmediato'} → ${nombrePropio(c.jefe_nuevo || '')}`,
                                                c.realizado_por ? `por ${nombrePropio(c.realizado_por)}` : null,
                                                c.nota
                                            ].filter(Boolean).join(' · ')}
                                        />
                                    ))}
                                </>
                            )}

                            {retiro && (
                                <>
                                    <Overline>Retiro</Overline>
                                    <Dl icon={UserX} etiqueta={retiro.tipo_retiro_nombre} valor={formatearFecha(retiro.fecha_retiro)} />
                                    <Dl icon={Calendar} etiqueta="Retiro en SSFF" valor={formatearFecha(retiro.fecha_retiro_ssff)} />
                                    <Dl icon={Calendar} etiqueta="Última conexión" valor={formatearFecha(retiro.fecha_ultima_conexion)} />
                                    <Dl icon={FileText} etiqueta="Motivo" valor={retiro.motivo_retiro} />
                                    <Dl icon={FileText} etiqueta="Justificación" valor={retiro.justificacion} />
                                    <Dl icon={Package} etiqueta="Entrega de equipo" valor={retiro.equipo_entregado ? 'Entregado' : null} />
                                    <Dl icon={Calendar} etiqueta="Certificación laboral y cesantías" valor={formatearFecha(retiro.fecha_entrega_certificacion)} />
                                </>
                            )}
                        </div>
                    ) : tab === 'Activos' ? (
                        activos.length === 0 ? (
                            <p className="ai-muted" style={{ fontSize: 14 }}>Este empleado no tiene activos asignados.</p>
                        ) : (
                            <div className="ai-stack">
                                {activos.map((activo) => (
                                    <div key={activo.id} className="ai-dl">
                                        <Package className="ai-ic" size={16} strokeWidth={1.75} />
                                        <div>
                                            <dt>{activo.tipo_activo || activo.tipo || 'Activo'}</dt>
                                            <dd>{activo.numero_placa} · Serial {activo.numero_serie_fabricante || '—'}</dd>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )
                    ) : tab === TAB_DOCUMENTOS ? (
                        <div className="ai-stack" style={{ gap: 16 }}>
                            {/* Expediente documental (migración 097): carpetas 1.SELECCION … 6.NOVEDADES. */}
                            <ExpedienteEmpleado empleadoId={empleadoId} soloLectura={soloLectura || retirado} onCambio={recargarDocumentos} />
                            {documentos
                                ? <DocumentosEmpleado empleadoId={empleadoId} documentos={documentos} soloLectura={soloLectura || retirado} onCambio={(nuevos) => { setDocumentos(nuevos); onDocumentosCambio?.(); }} />
                                : <p className="ai-muted" style={{ fontSize: 14 }}>No se pudieron cargar los documentos del empleado.</p>}
                            {documentosHydra && (
                                <div>
                                    <Overline>Enviados por Hydra</Overline>
                                    <p className="ai-help" style={{ marginTop: 0 }}>
                                        Documentos que envió Hydra al pasar a contratación{documentosHydra.lote_nombre ? ` (lote "${documentosHydra.lote_nombre}")` : ''}.
                                    </p>
                                    <DocumentosHydra
                                        info={documentosHydra}
                                        descargar={(documentoId) => contratacionHydraService.descargarDocumentoEmpleado(empleadoId, documentoId)}
                                    />
                                </div>
                            )}
                        </div>
                    ) : tab === 'Novedades' ? (
                        (novedades || []).length === 0 ? (
                            <p className="ai-muted" style={{ fontSize: 14 }}>Sin novedades registradas.</p>
                        ) : (
                            <div className="ai-stack">
                                {novedades.map((n) => (
                                    <div key={n.idnovedad_rrhh} className="ai-dl">
                                        <AlertCircle className="ai-ic" size={16} strokeWidth={1.75} />
                                        <div>
                                            <dt>{n.tipo_novedad_nombre}</dt>
                                            <dd>{formatearFecha(n.fecha_inicial)}{n.fecha_final ? ` – ${formatearFecha(n.fecha_final)}` : ''}</dd>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )
                    ) : (
                        (traspasos || []).length === 0 ? (
                            <p className="ai-muted" style={{ fontSize: 14 }}>Sin traspasos registrados.</p>
                        ) : (
                            <div className="ai-stack">
                                {traspasos.map((t) => (
                                    <div key={t.idtraspaso} className="ai-dl">
                                        <ArrowLeftRight className="ai-ic" size={16} strokeWidth={1.75} />
                                        <div>
                                            <dt>{formatearFecha(t.fecha_inicio)}</dt>
                                            <dd>{[t.area_nueva_nombre, t.cargo_nuevo_nombre].filter(Boolean).join(' · ') || 'Traspaso registrado'}</dd>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )
                    )}
                </div>

                {!soloLectura && confirmarInhabilitar && (
                    <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border)', background: 'color-mix(in srgb, var(--danger) 6%, transparent)', fontSize: 13 }}>
                        <p style={{ margin: '0 0 10px' }}>
                            <strong>¿Inhabilitar a {nombrePropio(empleado?.nombre_completo || '')}?</strong> Queda pendiente por paz y salvo y se le avisa a su
                            coordinador, su jefe y su director. Desde ese momento no se podrá editar su información ni traspasarlo: solo registrar su retiro.
                        </p>
                        <div className="ai-row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                            <button type="button" className="ai-btn ai-btn--secondary" onClick={() => setConfirmarInhabilitar(false)} disabled={inhabilitando}>Cancelar</button>
                            <button type="button" className="ai-btn ai-btn--danger" onClick={inhabilitar} disabled={inhabilitando}
                                style={{ background: 'var(--danger)', color: '#fff', borderColor: 'var(--danger)' }}>
                                {inhabilitando ? <Loader2 size={16} className="animate-spin" /> : <Ban size={16} strokeWidth={1.75} />}
                                Sí, inhabilitar
                            </button>
                        </div>
                    </div>
                )}

                {!soloLectura && avisoInhabilitar && (
                    <p role="status" style={{ margin: 0, padding: '8px 24px', fontSize: 13, color: avisoInhabilitar.tipo === 'ok' ? 'var(--success)' : 'var(--danger)' }}>
                        {avisoInhabilitar.texto}
                    </p>
                )}

                {!soloLectura && (
                    // Con Inhabilitar son 4 botones: en 520px no caben en una fila y se salían del panel.
                    <div className="ai-modal-foot" style={{ flexWrap: 'wrap', rowGap: 8 }}>
                        <button
                            type="button"
                            className="ai-btn ai-btn--secondary"
                            onClick={() => onTraspaso?.(empleadoId)}
                            disabled={!puedeTraspasar}
                            title={inhabilitado ? MSG_INHABILITADO : empleado && !puedeTraspasar ? 'Solo se traspasa a un empleado con contrato vigente' : undefined}
                        >
                            <ArrowLeftRight size={16} strokeWidth={1.75} />
                            Traspasar
                        </button>
                        <button
                            type="button"
                            className="ai-btn ai-btn--secondary"
                            onClick={() => { setAvisoInhabilitar(null); setConfirmarInhabilitar(true); }}
                            disabled={!puedeInhabilitar || confirmarInhabilitar}
                            title={inhabilitado ? 'Ya está inhabilitado, pendiente por paz y salvo' : empleado && !puedeInhabilitar ? 'Solo se inhabilita a un empleado con contrato vigente' : 'Próximo a retirarse: avisa a su coordinador, jefe y director'}
                            style={puedeInhabilitar ? { color: 'var(--danger)' } : undefined}
                        >
                            <Ban size={16} strokeWidth={1.75} />
                            {inhabilitado ? 'Inhabilitado' : 'Inhabilitar'}
                        </button>
                        <button type="button" className="ai-btn ai-btn--secondary" onClick={() => onRetiro?.(empleadoId)} disabled={!empleado}>
                            <UserX size={16} strokeWidth={1.75} />
                            {retiro ? 'Ver retiro' : 'Registrar retiro'}
                        </button>
                        <button type="button" className="ai-btn ai-btn--primary" onClick={() => onEditar?.(empleado)} disabled={!empleado || inhabilitado || retirado}
                            title={inhabilitado ? MSG_INHABILITADO : retirado ? MSG_RETIRADO : undefined}>
                            <Edit3 size={16} strokeWidth={1.75} />
                            Editar
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};

export default EmpleadoDrawer;
