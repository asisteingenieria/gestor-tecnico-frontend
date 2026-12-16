import React, { useEffect, useState } from 'react';
import { NavLink, useSearchParams } from 'react-router-dom';
import { Users, CalendarRange, ClipboardList, UserMinus, Palmtree, Contact, Network, CalendarClock, Clock3 } from 'lucide-react';
import { useBaseEquipo } from '../../utils/rutaEquipo';
import { asistenciaService } from '../../services/api';

// "Equipo" es una sola opción del menú con tres vistas: hoy (en vivo), el histórico mes a mes y las
// novedades de RRHH del equipo (asistencia.md §56), y los retiros de Claro para la Red Maestra (§59).
// El jefe las ve bajo /operaciones y el coordinador bajo /asistencia (§57).
const VISTAS = [
    { ruta: '/equipo', label: 'Hoy', icono: <Users size={14} strokeWidth={1.75} /> },
    { ruta: '/equipo/mes', label: 'Histórico', icono: <CalendarRange size={14} strokeWidth={1.75} /> },
    // Horarios en solo consulta, solo para el coordinador (asistencia.md §146): el jefe ya tiene "Horarios" en el menú.
    { ruta: '/equipo/horarios', label: 'Horarios', icono: <CalendarClock size={14} strokeWidth={1.75} />, soloCoordinador: true },
    // Horas extra de su equipo y su centro de costo, solo consulta (§147).
    { ruta: '/equipo/horas-extra', label: 'Horas extra', icono: <Clock3 size={14} strokeWidth={1.75} />, soloCoordinador: true },
    { ruta: '/equipo/novedades', label: 'Novedades', icono: <ClipboardList size={14} strokeWidth={1.75} /> },
    // Pasivo vacacional de su gente en días (claude/modulo recursoshumanos.md §58.6).
    { ruta: '/equipo/vacaciones', label: 'Vacaciones', icono: <Palmtree size={14} strokeWidth={1.75} /> },
    // Retiros solo para el jefe que gestiona (/operaciones; el coordinador no, §61) y con retiros de T&T (§122).
    { ruta: '/equipo/retiros', label: 'Retiros', icono: <UserMinus size={14} strokeWidth={1.75} />, soloGestion: true, permiso: 'ver_retiros' },
    // Información laboral de su gente y su Excel, solo para jefes y directores (asistencia.md §115).
    { ruta: '/equipo/personal', label: 'Personal', icono: <Contact size={14} strokeWidth={1.75} />, soloGestion: true, permiso: 'ver_personal' },
    // Coordinadores y su gente, y el cambio de coordinador: solo los jefes del parámetro (asistencia.md §135).
    { ruta: '/equipo/coordinadores', label: 'Coordinadores', icono: <Network size={14} strokeWidth={1.75} />, soloGestion: true, permiso: 'ver_coordinadores' }
];

const SelectorVistaEquipo = () => {
    const base = useBaseEquipo();
    // Pestañas con permiso propio del servidor (Personal: solo jefes de área y directores, no coordinadores, §115).
    const [permisos, setPermisos] = useState({});
    useEffect(() => {
        let vigente = true;
        asistenciaService.getPermisosEquipo()
            .then(({ data }) => { if (vigente) setPermisos(data || {}); })
            .catch(() => {});
        return () => { vigente = false; };
    }, []);
    // La campaña elegida (§68) sigue al pasar de Hoy a Histórico; Novedades y Retiros son solo de su equipo.
    const [searchParams] = useSearchParams();
    const campania = searchParams.get('campania');
    const sufijo = (ruta) => (campania && (ruta === '/equipo' || ruta === '/equipo/mes') ? `?campania=${encodeURIComponent(campania)}` : '');
    return (
        <div className="ai-seg" aria-label="Vista del equipo">
            {VISTAS.filter((v) => (!v.soloGestion || base === '/operaciones') && (!v.soloCoordinador || base === '/asistencia') && (!v.permiso || permisos[v.permiso])).map(({ ruta, label, icono }) => (
                <NavLink key={ruta} to={`${base}${ruta}${sufijo(ruta)}`} end className={({ isActive }) => (isActive ? 'is-active' : '')}>
                    {icono} {label}
                </NavLink>
            ))}
        </div>
    );
};

export default SelectorVistaEquipo;
