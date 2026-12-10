import React, { useEffect, useRef, useState } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { asistenciaService, cambioTurnoService } from '../../services/api';
import { alCambiarContadores } from '../../utils/eventosAsistencia';
import { escucharAsistencia } from '../../utils/socketAsistencia';
import { nombrePropio } from '../../utils/formatoRRHH';
import CampanaAlertas from './CampanaAlertas';
import {
    Clock, Calendar, History, BarChart3, Users, CalendarClock, Clock3, FileSpreadsheet, Repeat,
    ChevronDown, Moon, Sun, LogOut, Menu, X, AlertTriangle, Contact
} from 'lucide-react';
import { RUTA_CONSULTA_RRHH } from '../SelectorConsultaRrhh';
import asisteMarkWhite from '../../assets/asiste-ui/asiste-mark-white.png';

const iniciales = (nombre = '') => nombre
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

const ROL_LABEL = {
    empleado: 'Empleado',
    director_operaciones: 'Director de Operaciones',
    recursosHumanos: 'Recursos Humanos',
    financiera: 'Financiera'
};

const AsistenciaLayout = () => {
    const { user, logout, isDirectorOperaciones, isRecursosHumanos, canConsultarRrhh } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [menuOpen, setMenuOpen] = useState(false);
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const [alertasEquipo, setAlertasEquipo] = useState(null);
    const [pendientesHorasExtra, setPendientesHorasExtra] = useState(null);
    // Cambios de turno (§50): el coordinador los pide y el jefe los aprueba. Quién ve la pestaña sale de
    // RRHH (jefe inmediato o gestor de alguien), no del rol.
    const [permisosCambioTurno, setPermisosCambioTurno] = useState({ puede_solicitar: false, puede_aprobar: false });
    const [pendientesCambioTurno, setPendientesCambioTurno] = useState(null);
    // Coordinador (jefe inmediato) sin gestión de asistencia: ve su equipo en consulta (§57). Sale de RRHH.
    const [puedeVerEquipo, setPuedeVerEquipo] = useState(false);
    // Retiros de Claro del equipo sin fecha de retiro en la Red Maestra (§59): alerta del portal.
    const [retirosPendientes, setRetirosPendientes] = useState(0);
    // Solo quien tiene retiros de la campaña T&T registra la fecha en la RM (§122).
    const [retirosAplica, setRetirosAplica] = useState(false);
    const [horaActual, setHoraActual] = useState(() => formatearHoraBogota(new Date()));
    const [tema, setTema] = useState(() => {
        if (typeof document === 'undefined') return 'light';
        const guardado = localStorage.getItem('ai-theme');
        if (guardado) document.documentElement.dataset.theme = guardado;
        return guardado || document.documentElement.dataset.theme || 'light';
    });
    const menuRef = useRef(null);
    const navLinksRef = useRef(null);

    const base = isDirectorOperaciones ? '/operaciones' : '/asistencia';

    const navPersonal = [
        { to: base, label: 'Mi jornada', icon: Clock, end: true },
        { to: `${base}/horario`, label: 'Mi horario', icon: Calendar },
        { to: `${base}/trazabilidad`, label: 'Trazabilidad', icon: History },
        { to: `${base}/estadisticas`, label: 'Estadísticas', icon: BarChart3 },
        ...(!isDirectorOperaciones ? [{ to: `${base}/horas-extra`, label: 'Horas extra', icon: Clock3 }] : []),
        ...(!isDirectorOperaciones && permisosCambioTurno.puede_solicitar ? [{ to: `${base}/cambios-turno`, label: 'Turnos y libres', icon: Repeat }] : []),
        ...(isRecursosHumanos ? [{ to: '/recursos-humanos', label: 'Recursos Humanos', icon: Users, end: true }] : []),
        // Directora de Gestión Humana (recursoshumanos §64): empleados, novedades, traspasos y pasivo en solo lectura.
        ...(canConsultarRrhh && !isRecursosHumanos ? [{ to: RUTA_CONSULTA_RRHH, label: 'Gestión Humana', icon: Contact }] : [])
    ];

    const navEquipo = isDirectorOperaciones ? [
        // Una sola entrada: hoy en vivo y, con el selector de la página, el histórico, las novedades y los retiros.
        // Retiros no va en el menú (no cabía, §63): se entra por Equipo → Retiros, el banner o la campana.
        { to: `${base}/equipo`, label: 'Equipo', icon: Users, count: alertasEquipo, alert: true },
        { to: `${base}/horarios`, label: 'Horarios', icon: CalendarClock },
        { to: `${base}/horas-extra`, label: 'Horas extra', icon: Clock3, count: pendientesHorasExtra },
        { to: `${base}/cambios-turno`, label: 'Turnos y libres', icon: Repeat, count: pendientesCambioTurno, alert: true },
        { to: `${base}/reporte-horas-extra`, label: 'Reporte horas extra', icon: FileSpreadsheet }
    ] : puedeVerEquipo ? [
        // Coordinador: solo consulta (hoy, histórico y novedades), sin horarios ni horas extra del equipo.
        // Tampoco Retiros: la fecha de retiro en la Red Maestra la registra solo el jefe que gestiona (§61).
        { to: `${base}/equipo`, label: 'Equipo', icon: Users, count: alertasEquipo, alert: true }
    ] : [];

    // Con más de 6 opciones (el jefe tiene 11, el coordinador 7) no caben junto a la marca, el reloj y el
    // usuario: van en una segunda fila que se parte en dos renglones si la pantalla es angosta, como en
    // RRHH/financiera, para que siempre se vean todas.
    const navEnSegundaFila = navPersonal.length + navEquipo.length > 6;

    useEffect(() => {
        if (!user || isDirectorOperaciones) return;
        asistenciaService.getPermisosEquipo()
            .then(({ data }) => setPuedeVerEquipo(Boolean(data.puede_ver)))
            .catch(() => setPuedeVerEquipo(false));
    }, [user, isDirectorOperaciones]);

    // Los contadores del menú se recargan al cambiar de pantalla y cuando una pantalla avisa
    // que los cambió sin cambiar de ruta (p. ej. al aprobar una hora extra).
    useEffect(() => {
        if (!isDirectorOperaciones && !puedeVerEquipo) return undefined;
        const cargarContadores = () => {
            if (isDirectorOperaciones) {
                asistenciaService.getRetirosEquipoPendientes()
                    .then(({ data }) => { setRetirosPendientes(Number(data.pendientes) || 0); setRetirosAplica(Boolean(data.aplica)); })
                    .catch(() => { setRetirosPendientes(0); setRetirosAplica(false); });
            }
            asistenciaService.getEquipo()
                .then(({ data }) => {
                    const conAlerta = data.filter((e) => e.estado === 'ausente' || e.alertas?.includes('llegada_tarde')).length;
                    setAlertasEquipo(conAlerta);
                })
                .catch(() => setAlertasEquipo(null));
            if (!isDirectorOperaciones) return;
            asistenciaService.getBandejaHorasExtra({ estado: 'pendiente' })
                .then(({ data }) => setPendientesHorasExtra(data.length))
                .catch(() => setPendientesHorasExtra(null));
        };
        cargarContadores();
        return alCambiarContadores(cargarContadores);
    }, [isDirectorOperaciones, puedeVerEquipo, location.pathname]);

    // Permisos de cambio de turno y, para el jefe, cuántas solicitudes tiene por aprobar (en vivo).
    useEffect(() => {
        if (!user) return undefined;
        const cargar = () => {
            cambioTurnoService.getPermisos()
                .then(({ data }) => {
                    setPermisosCambioTurno(data);
                    // Aprueba el director (lo de sus jefes) y el jefe de operaciones (lo de sus coordinadores, §86).
                    if (!data.puede_aprobar && !data.puede_aprobar_novedades) return setPendientesCambioTurno(null);
                    return cambioTurnoService.getBandeja({ estado: 'pendiente' }).then((r) => setPendientesCambioTurno(r.data.length));
                })
                .catch(() => setPendientesCambioTurno(null));
        };
        cargar();
        const quitarContadores = alCambiarContadores(cargar);
        const quitarSocket = escucharAsistencia('asistencia:notificacion', cargar);
        return () => { quitarContadores(); quitarSocket(); };
    }, [user, location.pathname]);

    // El menú se desplaza en horizontal con la barra oculta: si no caben todas las pestañas, la activa
    // se trae a la vista para que no quede cortada.
    useEffect(() => {
        navLinksRef.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [location.pathname, navEquipo.length, navPersonal.length]);

    useEffect(() => {
        const id = setInterval(() => setHoraActual(formatearHoraBogota(new Date())), 30000);
        return () => clearInterval(id);
    }, []);

    useEffect(() => {
        const cerrarFuera = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
        };
        document.addEventListener('mousedown', cerrarFuera);
        return () => document.removeEventListener('mousedown', cerrarFuera);
    }, []);

    const handleLogout = () => {
        logout();
        navigate('/login');
    };

    const toggleTema = () => {
        const siguiente = tema === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = siguiente;
        localStorage.setItem('ai-theme', siguiente);
        setTema(siguiente);
    };

    const nombreUsuario = user?.full_name || user?.fullName || '';
    // Bajo el nombre va el cargo del contrato activo (login y /auth/me); sin contrato, el rol.
    const rolLabel = user?.cargo
        ? nombrePropio(user.cargo)
        : (user?.role === 'empleado' && isDirectorOperaciones ? 'Jefe de equipo' : (ROL_LABEL[user?.role] || ''));

    const renderLink = ({ to, label, icon: Icon, end, count, alert }) => (
        <NavLink
            key={to}
            to={to}
            end={end}
            title={label}
            className={({ isActive }) => `ai-topnav-link${isActive ? ' is-active' : ''}`}
        >
            <Icon className="ai-ic" size={16} strokeWidth={1.75} />
            <span className="ai-topnav-link-text">{label}</span>
            {count !== null && count !== undefined && (
                <span className={`ai-count${alert && count > 0 ? ' is-alert' : ''}`}>{count}</span>
            )}
        </NavLink>
    );

    const enlacesNav = (
        <>
            {navPersonal.map(renderLink)}
            {navEquipo.length > 0 && (
                <>
                    <span className="ai-topnav-sep" />
                    {navEquipo.map(renderLink)}
                </>
            )}
        </>
    );

    return (
        <div className="ai-scope" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
            <nav className="ai-topnav">
                <NavLink to={base} className="ai-brand" style={{ textDecoration: 'none' }}>
                    <img src={asisteMarkWhite} alt="" style={{ width: 30, height: 'auto', display: 'block' }} />
                    <div>
                        <div className="ai-brand-name">ASISTE ING</div>
                        <div className="ai-brand-sub">Asistencia</div>
                    </div>
                </NavLink>

                {!navEnSegundaFila && (
                    <div className="ai-topnav-links" style={{ display: 'none' }} data-desktop-nav ref={navLinksRef}>
                        {enlacesNav}
                    </div>
                )}

                <button
                    type="button"
                    className="ai-icon-btn"
                    style={{ marginLeft: 'auto', display: 'none' }}
                    data-mobile-toggle
                    onClick={() => setMobileNavOpen((o) => !o)}
                    aria-label="Abrir menú"
                >
                    {mobileNavOpen ? <X size={20} strokeWidth={1.75} /> : <Menu size={20} strokeWidth={1.75} />}
                </button>

                <div className="ai-row" style={{ marginLeft: 'auto', gap: 8 }} data-topnav-actions>
                    <span className="ai-clock-chip">{horaActual}</span>
                    <CampanaAlertas
                        rutaCambiosTurno={permisosCambioTurno.puede_solicitar || permisosCambioTurno.puede_aprobar || permisosCambioTurno.puede_aprobar_novedades ? `${base}/cambios-turno` : null}
                        rutaHorasExtra={`${base}/horas-extra`}
                        rutaRetiros={isDirectorOperaciones && retirosAplica ? `${base}/equipo/retiros` : null}
                    />

                    <div style={{ position: 'relative' }} ref={menuRef}>
                        <button
                            type="button"
                            className="ai-user-menu"
                            style={{ background: 'transparent', borderColor: 'rgba(255,255,255,.18)', cursor: 'pointer' }}
                            onClick={() => setMenuOpen((o) => !o)}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                        >
                            <span className="ai-avatar ai-avatar--brand ai-avatar--sm">{iniciales(nombreUsuario)}</span>
                            <span style={{ textAlign: 'left', lineHeight: 1.2 }}>
                                <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#fff' }}>{nombreUsuario}</span>
                                <span style={{ display: 'block', fontSize: 11, color: '#8fa9cc' }}>{rolLabel}</span>
                            </span>
                            <ChevronDown size={16} strokeWidth={1.75} style={{ color: '#8fa9cc' }} />
                        </button>

                        {menuOpen && (
                            <div
                                role="menu"
                                style={{
                                    position: 'absolute', right: 0, top: 'calc(100% + 8px)', width: 220, zIndex: 50,
                                    background: 'var(--surface-100)', border: '1px solid var(--border)',
                                    borderRadius: 'var(--radius-md)', boxShadow: 'var(--shadow-pop)', padding: 4, color: 'var(--ink)'
                                }}
                            >
                                <button type="button" className="ai-nav-item" style={{ width: '100%', color: 'var(--ink-muted)' }} onClick={toggleTema}>
                                    {tema === 'dark' ? <Sun className="ai-ic" size={16} strokeWidth={1.75} /> : <Moon className="ai-ic" size={16} strokeWidth={1.75} />}
                                    Tema {tema === 'dark' ? 'claro' : 'oscuro'}
                                </button>
                                <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
                                <button
                                    type="button"
                                    className="ai-nav-item"
                                    style={{ width: '100%', color: 'var(--danger)' }}
                                    onClick={handleLogout}
                                >
                                    <LogOut className="ai-ic" size={16} strokeWidth={1.75} />
                                    Cerrar sesión
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </nav>

            {navEnSegundaFila && (
                <div className="ai-subnav" style={{ display: 'none' }} data-desktop-nav>
                    {enlacesNav}
                </div>
            )}

            {mobileNavOpen && (
                <div style={{ background: 'var(--sidebar-bg)', padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', gap: 4 }} data-mobile-nav>
                    {[...navPersonal, ...navEquipo].map(({ to, label, icon: Icon, end, count, alert }) => (
                        <NavLink
                            key={to}
                            to={to}
                            end={end}
                            onClick={() => setMobileNavOpen(false)}
                            className={({ isActive }) => `ai-nav-item${isActive ? ' is-active' : ''}`}
                            style={{ color: 'var(--sidebar-ink)' }}
                        >
                            <Icon className="ai-ic" size={16} strokeWidth={1.75} />
                            {label}
                            {count !== null && count !== undefined && (
                                <span className={`ai-count${alert && count > 0 ? ' is-alert' : ''}`}>{count}</span>
                            )}
                        </NavLink>
                    ))}
                </div>
            )}

            <main style={{ flex: 1, background: 'var(--surface-0)' }}>
                {isDirectorOperaciones && retirosPendientes > 0 && !location.pathname.endsWith('/equipo/retiros') && (
                    <div role="alert" style={{
                        display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 24px',
                        background: 'var(--warning-soft, #fff4e5)', color: 'var(--ink)', borderBottom: '1px solid var(--border)', fontSize: 14
                    }}>
                        <AlertTriangle size={16} strokeWidth={1.75} style={{ color: 'var(--warning)' }} />
                        <span>
                            RRHH registró {retirosPendientes === 1 ? 'un retiro' : `${retirosPendientes} retiros`} de Claro en tu equipo
                            sin fecha de retiro en la Red Maestra.
                        </span>
                        <button type="button" className="ai-btn ai-btn--primary ai-btn--sm" onClick={() => navigate(`${base}/equipo/retiros`)}>
                            Ver retirados
                        </button>
                    </div>
                )}
                <Outlet />
            </main>

            <style>{`
                [data-desktop-nav] { display: none; }
                [data-mobile-toggle] { display: none; }
                [data-topnav-actions] { flex: none; }
                .ai-subnav {
                    flex-wrap: wrap; gap: 2px 4px; padding: 0 var(--space-8);
                    background: var(--sidebar-bg); border-top: 1px solid rgba(255,255,255,.08);
                }
                .ai-subnav .ai-topnav-link { height: 44px; }
                @media (min-width: 768px) {
                    [data-desktop-nav] { display: flex !important; }
                    [data-mobile-nav] { display: none !important; }
                }
                @media (max-width: 767px) {
                    [data-mobile-toggle] { display: inline-grid !important; }
                    [data-topnav-actions] { display: none !important; }
                }
                @media (min-width: 768px) and (max-width: 1279px) {
                    .ai-topnav-links .ai-topnav-link-text { display: none; }
                }
            `}</style>
        </div>
    );
};

function formatearHoraBogota(fecha) {
    return fecha.toLocaleTimeString('es-CO', { timeZone: 'America/Bogota', hour: '2-digit', minute: '2-digit' });
}

export default AsistenciaLayout;
