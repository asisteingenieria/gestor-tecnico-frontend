import React from 'react';

/** Desplegable "Coordinador" (§142): solo si hay más de un coordinador en la vista. */
const FiltroCoordinador = ({ opciones, value, onChange }) => {
    if (opciones.length < 2) return null;
    return (
        <select className="ai-input ai-monitor-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Coordinador"
            title="Ver solo el equipo de un coordinador de tu centro de costo">
            <option value="">Todos los coordinadores ({opciones.length})</option>
            {opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto} ({o.n})</option>)}
        </select>
    );
};

export default FiltroCoordinador;
