import React from 'react';
import { usaAsislock, ESTADOS_FILTRO } from '../../utils/monitorAsistencia';

const PAUSAS = new Set(['break', 'bano', 'almuerzo', 'capacitacion', 'desconectado']);

// Filtro "Estado" de las vistas de Equipo hoy (jefes, directores, coordinadores y financiera): el estado fino de
// cada persona en este momento (utils/monitorAsistencia.estadoMonitor). Se combina con los mosaicos, la búsqueda y
// los filtros de centro de costo y cargo. Cada opción lleva cuántas personas están en ese estado.
/** `filas` = [{ emp, est }] antes de este filtro, para contar cuántas hay en cada estado. */
const FiltroEstadoMonitor = ({ value, onChange, filas }) => {
    // Si nadie usa AsisLock (staff), sin pausas y "Conectado" es "Presente"; una opción elegida nunca se esconde.
    const conAsislock = filas.some((f) => usaAsislock(f.emp));
    const opciones = ESTADOS_FILTRO
        .filter((o) => conAsislock || !PAUSAS.has(o.id) || o.id === value)
        .map((o) => ({ ...o, label: !conAsislock && o.id === 'conectado' ? 'Presente' : o.label, total: filas.filter((f) => o.claves.includes(f.est.clave)).length }));
    return (
        <select className="ai-input ai-monitor-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Estado">
            <option value="">Todos los estados ({filas.length})</option>
            {opciones.map((o) => <option key={o.id} value={o.id}>{o.label} ({o.total})</option>)}
        </select>
    );
};

export default FiltroEstadoMonitor;
