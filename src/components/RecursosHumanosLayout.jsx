import React, { useEffect, useRef, useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { novedadRrhhService, contratacionHydraService } from '../services/api';
import { iniciales } from '../utils/formatoRRHH';
import CampanaAlertas from './asistencia/CampanaAlertas';
import {
    Users, ClipboardList, ArrowLeftRight, CalendarDays, UserPlus, Clock, FileSpreadsheet,
    BarChart3, LayoutDashboard, Activity, Search, Repeat, ChevronDown, User, Moon, Sun, LogOut, Menu, X, Briefcase
, CalendarRange, CalendarClock, Fingerprint
} from 'lucide-react';
import asisteMarkWhite from '../assets/asiste-ui/asiste-mark-white.png';

const NAV_ITEMS = [
    { to: '/recursos-humanos', label: 'Empleados', icon: Users, end: true },
    { to: '/recursos-humanos/contratacion-hydra', label: 'Contratación Hydra', icon: UserPlus, countKey: 'contratacion' },
    { to: '/recursos-humanos/novedades', label: 'Novedades', icon: ClipboardList, countKey: 'novedades' },
    { to: '/recursos-humanos/traspasos', label: 'Traspasos', icon: ArrowLeftRight },
    { to: '/recursos-humanos/vacaciones', label: 'Pasivo vacacional', icon: CalendarDays },
    // Catálogo de cargos con sus clientes y sueldo de referencia (§61). Solo Recursos Humanos: financiera no lo ve.
    { to: '/recursos-humanos/cargos', label: 'Cargos', icon: Briefcase, soloRrhh: true },
    // Su propia asistencia (asistencia.md §19): RRHH no tiene cuenta de empleado aparte.
    { to: '/asistencia', label: 'Mi asistencia', icon: Clock }
];

// Financiera ve todo lo de RRHH y además los reportes de horas extras de los jefes y la
// trazabilidad de asistencia por campaña (asistencia.md §32).
const NAV_FINANCIERA = [
    // Home (asistencia.md §37): tablero del mes de RRHH, asistencia, horas extra y costos. Va primero.
    { to: '/recursos-humanos/home', label: 'Home', icon: LayoutDashboard },
    { to: '/recursos-humanos/reportes-horas-extra', label: 'Horas extra', icon: FileSpreadsheet },
    // Jornada de hoy de todos en vivo (§47); el histórico es el reporte de asistencia y la trazabilidad.
    { to: '/recursos-humanos/asistencia-en-vivo', label: 'Asistencia en vivo', icon: Activity },
    // Reporte + trazabilidad en una sola pestaña: comparativo, calendario diario y detalle por empleado.
    { to: '/recursos-humanos/asistencia-mensual', label: 'Reporte Asistencia', icon: BarChart3 },
    // Solicitudes de cambio de turno de los coordinadores y su respuesta, solo lectura (§50).
    { to: '/recursos-humanos/cambios-turno', label: 'Turnos y libres', icon: Repeat }
];

// Workforce (migración 114, recursoshumanos §65): solo consulta, con descarga en Excel. Sin datos personales,
// documentos, salarios ni pesos; el servidor recorta lo que no le corresponde.
export const RUTA_WORKFORCE = '/workforce';
const NAV_WORKFORCE = [
    { to: RUTA_WORKFORCE, label: 'Personal', icon: Users, end: true },
    { to: `${RUTA_WORKFORCE}/novedades`, label: 'Novedades', icon: ClipboardList },
    { to: `${RUTA_WORKFORCE}/traspasos`, label: 'Traspasos', icon: ArrowLeftRight },
    { to: `${RUTA_WORKFORCE}/vacaciones`, label: 'Pasivo vacacional', icon: CalendarDays },
    { to: `${RUTA_WORKFORCE}/asistencia`, label: 'Asistencia', icon: CalendarRange },
    { to: `${RUTA_WORKFORCE}/biometrico`, label: 'Estado biométrico', icon: Fingerprint },
    { to: `${RUTA_WORKFORCE}/horarios`, label: 'Horarios', icon: CalendarClock },
    { to: `${RUTA_WORKFORCE}/horas-extra`, label: 'Horas extra', icon: FileSpreadsheet },
    { to: `${RUTA_WORKFORCE}/novedades-asistencia`, label: 'Novedades de asistencia', icon: Repeat }
];

const RecursosHumanosLayout = () => {
    const { user, logout, isFinanciera, isSst, isWorkforce } = useAuth();
    const navigate = useNavigate();
    const [menuOpen, setMenuOpen] = useState(false);
    const [mobileNavOpen, setMobileNavOpen] = useState(false);
    const [totalNovedades, setTotalNovedades] = useState(null);
    // Lotes de Hydra que todavía requieren trabajo de RRHH (en completitud o listos).
    const [lotesAbiertos, setLotesAbiertos] = useState(null);
    const [tema, setTema] = useState(() => (typeof document !== 'undefined' && document.documentElement.dataset.theme) || 'light');
    const menuRef = useRef(null);

    useEffect(() => {
        if (isWorkforce) return; // sin contadores: no ve Contratación Hydra
        if (!isSst) {
            novedadRrhhService.getAll()
                .then(({ data }) => setTotalNovedades(data.novedades?.length ?? null))
                .catch(() => setTotalNovedades(null));
        }
        // SST: lotes con exámenes médicos por resolver; RRHH: lotes sin registrar.
        contratacionHydraService.getLotes()
            .then(({ data }) => setLotesAbiertos(isSst
                ? data.lotes.filter(l => l.examenes_pendientes > 0).length
                : data.lotes.filter(l => l.estado === 'abierto' || l.estado === 'listo').length))
            .catch(() => setLotesAbiertos(null));
    }, [isSst, isWorkforce]);

    const contadores = { novedades: totalNovedades, contratacion: lotesAbiertos || null };
    // SST (migración 089): solo Contratación Hydra (exámenes médicos) y su propia asistencia.
    const navItems = isWorkforce
        ? NAV_WORKFORCE
        : isSst
        ? NAV_ITEMS.filter(i => i.countKey === 'contratacion' || i.to === '/asistencia')
        : isFinanciera
            ? [NAV_FINANCIERA[0], ...NAV_ITEMS.slice(0, -1).filter(i => !i.soloRrhh), ...NAV_FINANCIERA.slice(1), NAV_ITEMS[NAV_ITEMS.length - 1]]
            : NAV_ITEMS;
    // Con más de 5 opciones (RRHH tiene 7, financiera 12) no caben junto a la marca, la búsqueda y el menú de
    // usuario en pantallas de 1366 px o menos: van en una segunda fila que se parte en dos renglones si la
    // pantalla es angosta, para que siempre se vean todas.
    const navEnSegundaFila = navItems.length > 5;

    const enlacesNav = navItems.map(({ to, label, icon: Icon, end, countKey }) => (
        <NavLink
            key={to}
            to={to}
            end={end}
            title={label}
            className={({ isActive }) => `ai-topnav-link${isActive ? ' is-active' : ''}`}
        >
            <Icon className="ai-ic" size={16} strokeWidth={1.75} />
            <span className="ai-topnav-link-text">{label}</span>
            {countKey && contadores[countKey] != null && (
                <span className="ai-count">{contadores[countKey]}</span>
            )}
        </NavLink>
    ));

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

    return (
        <div className="ai-scope" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
            <nav className="ai-topnav">
                <NavLink to={isWorkforce ? RUTA_WORKFORCE : '/recursos-humanos'} className="ai-brand" style={{ textDecoration: 'none' }}>
                    <img src={asisteMarkWhite} alt="" style={{ width: 30, height: 'auto', display: 'block' }} />
                    <div>
                        <div className="ai-brand-name">ASISTE ING</div>
                        <div className="ai-brand-sub">Gestión Humana</div>
                    </div>
                </NavLink>

                {!navEnSegundaFila && (
                    <div className="ai-topnav-links" style={{ display: 'none' }} data-desktop-nav>
                        {enlacesNav}
                    </div>
                )}

                <button
                    type="button"
                    className="ai-icon-btn"
                    style={{ marginLeft: 'auto', display: 'none' }}
                    data-mobile-toggle
                    onClick={() => setMobileNavOpen(o => !o)}
                    aria-label="Abrir menú"
                >
                    {mobileNavOpen ? <X size={20} strokeWidth={1.75} /> : <Menu size={20} strokeWidth={1.75} />}
                </button>

                <div className="ai-row" style={{ marginLeft: 'auto', gap: 4 }} data-topnav-actions>
                    <button type="button" className="ai-icon-btn" aria-label="Buscar" title="Buscar (Ctrl K)">
                        <Search size={18} strokeWidth={1.75} />
                    </button>
                    {/* Campana del portal (traspasos y cambios de turno, asistencia.md §50). */}
                    {!isWorkforce && <CampanaAlertas rutaCambiosTurno={isFinanciera ? '/recursos-humanos/cambios-turno' : null} />}

                    <div style={{ position: 'relative' }} ref={menuRef}>
                        <button
                            type="button"
                            className="ai-user-menu"
                            style={{ background: 'transparent', borderColor: 'rgba(255,255,255,.18)', cursor: 'pointer' }}
                            onClick={() => setMenuOpen(o => !o)}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                        >
                            <span className="ai-avatar ai-avatar--brand ai-avatar--sm">{iniciales(nombreUsuario)}</span>
                            <span style={{ textAlign: 'left', lineHeight: 1.2 }}>
                                <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#fff' }}>{nombreUsuario}</span>
                                <span style={{ display: 'block', fontSize: 11, color: '#8fa9cc' }}>{isFinanciera ? 'Financiera' : isSst ? 'SST' : isWorkforce ? 'Workforce' : 'Recursos Humanos'}</span>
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
                                <button type="button" className="ai-nav-item" style={{ width: '100%', color: 'var(--ink-muted)' }}>
                                    <User className="ai-ic" size={16} strokeWidth={1.75} />
                                    Mi perfil
                                </button>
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
                    {navItems.map(({ to, label, icon: Icon, end, countKey }) => (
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
                            {countKey && contadores[countKey] != null && (
                                <span className="ai-count">{contadores[countKey]}</span>
                            )}
                        </NavLink>
                    ))}
                </div>
            )}

            <main style={{ flex: 1, background: 'var(--surface-0)' }}>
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
                @media (min-width: 768px) and (max-width: 1099px) {
                    .ai-topnav-links .ai-topnav-link-text { display: none; }
                }
            `}</style>
        </div>
    );
};

export default RecursosHumanosLayout;
