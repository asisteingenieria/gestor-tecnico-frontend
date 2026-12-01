import React from 'react';
import { NavLink } from 'react-router-dom';
import { Contact, ClipboardList, ArrowLeftRight, Palmtree } from 'lucide-react';

// Consulta de RRHH de la Directora de Gestión Humana (claude/modulo recursoshumanos.md §64): entra con su
// cédula al portal de asistencia y, desde "Gestión Humana", ve en solo lectura las cuatro vistas de RRHH.
export const RUTA_CONSULTA_RRHH = '/gestion-humana';

const VISTAS = [
    { ruta: RUTA_CONSULTA_RRHH, label: 'Empleados', icono: <Contact size={14} strokeWidth={1.75} /> },
    { ruta: `${RUTA_CONSULTA_RRHH}/novedades`, label: 'Novedades', icono: <ClipboardList size={14} strokeWidth={1.75} /> },
    { ruta: `${RUTA_CONSULTA_RRHH}/traspasos`, label: 'Traspasos', icono: <ArrowLeftRight size={14} strokeWidth={1.75} /> },
    { ruta: `${RUTA_CONSULTA_RRHH}/vacaciones`, label: 'Pasivo vacacional', icono: <Palmtree size={14} strokeWidth={1.75} /> }
];

const SelectorConsultaRrhh = () => (
    <div className="ai-seg" aria-label="Vista de Gestión Humana">
        {VISTAS.map(({ ruta, label, icono }) => (
            <NavLink key={ruta} to={ruta} end className={({ isActive }) => (isActive ? 'is-active' : '')}>
                {icono} {label}
            </NavLink>
        ))}
    </div>
);

export default SelectorConsultaRrhh;
