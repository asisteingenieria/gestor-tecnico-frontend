import React, { useEffect, useMemo, useState } from 'react';
import { Fingerprint, Users, AlertTriangle, CheckCircle2, UserX, Download, Building2, Clock, Copy } from 'lucide-react';
import * as XLSX from 'xlsx';
import { EncabezadoVista, Mosaicos, Mosaico, BarraFiltros, CampoBusqueda, TablaVista, CargandoVista, VistaVacia, TONO } from '../ui';
import { financieraService, workforceHorarioService } from '../../services/api';
import { nombrePropio, primeraMayuscula } from '../../utils/formatoRRHH';

// Estado biométrico (backend asistencia.md §151): en qué departamento de ZKBio (el biométrico) marcó cada empleado
// activo por última vez en el periodo. "Departamento errado" = VISITANTES: su asistencia se toma igual por la cédula,
// pero hay que reportarlo al área encargada del biométrico para que lo pase a su departamento (§150). "Usuario duplicado" =
// marcó con dos o más usuarios (pin) de ZKBio con la misma cédula (§153): hay que dejarle uno solo.

const PERIODOS = [1, 7, 15, 31];
const ESTADO = {
    errado: { label: 'Departamento errado', badge: 'ai-badge--warning' },
    ok: { label: 'Marca', badge: 'ai-badge--success' },
    sin_marcaciones: { label: 'Sin marcaciones', badge: 'ai-badge--neutral' }
};
const fechaHora = (v) => (v ? new Date(v).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : '—');
const MEDIDO = { biometrico: 'Biométrico', asislock: 'AsisLock' };

const EstadoBiometrico = () => {
    const [campanias, setCampanias] = useState([]);
    const [campaniaId, setCampaniaId] = useState('');
    const [dias, setDias] = useState(7);
    const [datos, setDatos] = useState(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState(null);
    const [busqueda, setBusqueda] = useState('');
    const [estado, setEstado] = useState('');
    const [departamento, setDepartamento] = useState('');
    const [medido, setMedido] = useState('');

    useEffect(() => {
        financieraService.getCampanias().then(({ data }) => setCampanias(data)).catch(() => setCampanias([]));
    }, []);

    useEffect(() => {
        setCargando(true);
        setError(null);
        workforceHorarioService.getEstadoBiometrico({ dias, ...(campaniaId ? { campania_id: campaniaId } : {}) })
            .then(({ data }) => setDatos(data))
            .catch((err) => setError(err.response?.data?.message || 'No se pudo cargar el estado biométrico'))
            .finally(() => setCargando(false));
    }, [campaniaId, dias]);

    const personas = datos?.personas || [];
    const departamentos = useMemo(() => [...new Set(personas.map((p) => p.departamento).filter(Boolean))].sort(), [personas]);
    const conteo = useMemo(() => personas.reduce((c, p) => ({ ...c, [p.estado]: (c[p.estado] || 0) + 1, duplicado: (c.duplicado || 0) + (p.duplicado ? 1 : 0) }), {}), [personas]);

    const filas = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return personas.filter((p) => (!estado || (estado === 'duplicado' ? p.duplicado : p.estado === estado))
            && (!departamento || p.departamento === departamento)
            && (!medido || p.se_mide_por === medido)
            && (!q || String(p.nombre || '').toLowerCase().includes(q) || String(p.cedula || '').includes(q)
                || String(p.centro_costo || '').toLowerCase().includes(q)))
            .sort((a, b) => (a.estado === 'errado' ? 0 : 1) - (b.estado === 'errado' ? 0 : 1)
                || Number(b.duplicado) - Number(a.duplicado) || String(a.nombre).localeCompare(String(b.nombre)));
    }, [personas, busqueda, estado, departamento, medido]);
    const visibles = filas.slice(0, 500);

    const descargar = () => {
        const hoja = XLSX.utils.json_to_sheet(filas.map((p) => ({
            'Cédula': p.cedula, Nombre: p.nombre, Cargo: p.cargo, 'Campaña': p.campania, 'Centro de costo': p.centro_costo,
            'Jefe inmediato': p.jefe_inmediato || '', 'Se mide por': MEDIDO[p.se_mide_por],
            'Departamento biométrico': p.departamento || '', 'Otros departamentos': p.otros_departamentos.join(', '),
            Estado: ESTADO[p.estado].label,
            'Usuarios en el biométrico': p.usuarios.length, 'Usuario duplicado': p.duplicado ? 'Sí' : 'No',
            'Detalle de usuarios (pin · departamento · marcaciones · última)': p.usuarios.map((u) => `${u.pin} · ${u.departamento || '—'} · ${u.marcaciones} · ${fechaHora(u.ultima)}`).join(' | '),
            Marcaciones: p.marcaciones, 'Días': p.dias, 'Última marcación': p.ultima ? fechaHora(p.ultima) : ''
        })));
        const libro = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(libro, hoja, 'Estado biométrico');
        XLSX.writeFile(libro, `estado_biometrico_${dias}_dias.xlsx`);
    };

    const filtrarEstado = (e) => setEstado(estado === e ? '' : e);

    return (
        <div className="ai-content">
            <EncabezadoVista icono={Fingerprint} titulo="Estado biométrico"
                subtitulo={`Departamento en que marca cada empleado en el biométrico · últimos ${dias} ${dias === 1 ? 'día' : 'días'}`}>
                <select className="ai-monitor-btn ai-monitor-select" value={campaniaId} onChange={(e) => setCampaniaId(e.target.value)} aria-label="Campaña">
                    <option value="">Todas las campañas</option>
                    {campanias.map((c) => <option key={c.idcampania} value={c.idcampania}>{primeraMayuscula(c.nombre)}</option>)}
                </select>
                <select className="ai-monitor-btn ai-monitor-select" value={dias} onChange={(e) => setDias(Number(e.target.value))} aria-label="Periodo">
                    {PERIODOS.map((d) => <option key={d} value={d}>{d === 1 ? 'Último día' : `Últimos ${d} días`}</option>)}
                </select>
                <button type="button" className="ai-monitor-btn" onClick={descargar} disabled={filas.length === 0}>
                    <Download size={15} strokeWidth={2} /> Descargar Excel
                </button>
            </EncabezadoVista>

            {cargando && !datos ? <CargandoVista /> : error ? <VistaVacia error>{error}</VistaVacia> : (
                <>
                    <Mosaicos>
                        <Mosaico color={TONO.info} icono={Users} valor={personas.length} label="Empleados activos" activo={!estado} onClick={() => setEstado('')} />
                        <Mosaico color={TONO.exito} icono={CheckCircle2} valor={conteo.ok || 0} label="Marcan en su departamento" activo={estado === 'ok'} onClick={() => filtrarEstado('ok')} />
                        <Mosaico color={(conteo.errado || 0) > 0 ? TONO.alerta : TONO.suave} icono={AlertTriangle} valor={conteo.errado || 0}
                            label="Departamento errado" detalle={(datos?.areas_alerta || []).join(', ')} activo={estado === 'errado'} onClick={() => filtrarEstado('errado')} />
                        <Mosaico color={(conteo.duplicado || 0) > 0 ? TONO.peligro : TONO.suave} icono={Copy} valor={conteo.duplicado || 0}
                            label="Usuario duplicado" detalle="dos usuarios con la misma cédula" activo={estado === 'duplicado'} onClick={() => filtrarEstado('duplicado')} />
                        <Mosaico color={TONO.neutro} icono={UserX} valor={conteo.sin_marcaciones || 0} label="Sin marcaciones" activo={estado === 'sin_marcaciones'} onClick={() => filtrarEstado('sin_marcaciones')} />
                    </Mosaicos>

                    <BarraFiltros>
                        <CampoBusqueda value={busqueda} onChange={setBusqueda} placeholder="Buscar por nombre, cédula o centro de costo..." />
                        <select className="ai-input ai-monitor-select" value={departamento} onChange={(e) => setDepartamento(e.target.value)} aria-label="Departamento biométrico">
                            <option value="">Todos los departamentos</option>
                            {departamentos.map((d) => <option key={d} value={d}>{d}</option>)}
                        </select>
                        <select className="ai-input ai-monitor-select" value={medido} onChange={(e) => setMedido(e.target.value)} aria-label="Se mide por">
                            <option value="">Biométrico y AsisLock</option>
                            <option value="biometrico">Se mide por biométrico</option>
                            <option value="asislock">Se mide por AsisLock</option>
                        </select>
                    </BarraFiltros>

                    {filas.length === 0 ? <VistaVacia icono={Fingerprint}>Nadie con esos filtros.</VistaVacia> : (
                        <TablaVista fija columnas={[
                            { id: 'persona', label: 'Persona', icono: Users },
                            { id: 'cargo', label: 'Cargo · centro de costo', icono: Building2 },
                            { id: 'medido', label: 'Se mide por', title: 'De dónde sale su asistencia' },
                            { id: 'depto', label: 'Departamento biométrico', icono: Fingerprint, title: 'Departamento de ZKBio de su última marcación' },
                            { id: 'usuarios', label: 'Usuarios', icono: Copy, title: 'Usuarios (pin) de ZKBio con que marcó; dos o más = duplicado' },
                            { id: 'marc', label: 'Marcaciones' },
                            { id: 'ultima', label: 'Última', icono: Clock }
                        ]}>
                            {visibles.map((p) => (
                                <tr key={p.users_company_id}>
                                    <td style={{ whiteSpace: 'normal' }}>{nombrePropio(p.nombre)}<div className="ai-muted" style={{ fontSize: 12 }}>{p.cedula} · {primeraMayuscula(p.campania || '')}</div></td>
                                    <td style={{ whiteSpace: 'normal' }}>{p.cargo || '—'}<div className="ai-muted" style={{ fontSize: 12 }}>{p.centro_costo || '—'}{p.jefe_inmediato ? ` · jefe: ${nombrePropio(p.jefe_inmediato)}` : ''}</div></td>
                                    <td>{MEDIDO[p.se_mide_por]}</td>
                                    <td style={{ whiteSpace: 'normal' }}>
                                        {p.departamento
                                            ? <span className={`ai-badge ${ESTADO[p.estado].badge}`} title={ESTADO[p.estado].label}>{p.departamento}</span>
                                            : <span className="ai-badge ai-badge--neutral">Sin marcaciones</span>}
                                        {p.otros_departamentos.length > 0 && <div className="ai-muted" style={{ fontSize: 11 }}>También: {p.otros_departamentos.join(', ')}</div>}
                                    </td>
                                    <td style={{ whiteSpace: 'normal' }}>
                                        {p.usuarios.length === 0 ? '—' : p.usuarios.map((u) => (
                                            <div key={u.pin} style={{ fontSize: 12 }}>
                                                <b>{u.pin}</b> · {u.departamento || '—'} · {u.marcaciones} · <span className="ai-muted">{fechaHora(u.ultima)}</span>
                                            </div>
                                        ))}
                                        {p.duplicado && <span className="ai-badge ai-badge--danger" style={{ marginTop: 2 }}>Duplicado</span>}
                                    </td>
                                    <td className="ai-num">{p.marcaciones ? `${p.marcaciones} en ${p.dias} ${p.dias === 1 ? 'día' : 'días'}` : '—'}</td>
                                    <td className="ai-num" style={{ whiteSpace: 'nowrap' }}>{fechaHora(p.ultima)}</td>
                                </tr>
                            ))}
                        </TablaVista>
                    )}
                    {filas.length > visibles.length && <p className="ai-muted" style={{ fontSize: 12 }}>Se ven 500 de {filas.length}; filtra o descarga el Excel para ver todos.</p>}
                </>
            )}
        </div>
    );
};

export default EstadoBiometrico;
