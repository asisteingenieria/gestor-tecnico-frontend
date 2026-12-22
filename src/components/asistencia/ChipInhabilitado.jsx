import React from 'react';
import { Ban } from 'lucide-react';
import { useInhabilitados } from '../../utils/inhabilitados';

const fmtDia = (v) => (v ? new Date(v).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: 'short', year: 'numeric' }) : '');

// Distintivo de empleado inhabilitado (backend recursoshumanos §80) junto al nombre, en histórico, horarios y hoy.
// No pinta nada si la persona no está inhabilitada. `inicio`: va antes del texto (margen a la derecha).
const ChipInhabilitado = ({ id, inicio = false }) => {
    const inhabilitados = useInhabilitados();
    if (!inhabilitados.has(Number(id))) return null;
    const desde = fmtDia(inhabilitados.get(Number(id)));
    return (
        <span
            title={`Inhabilitado${desde ? ` desde el ${desde}` : ''}: próximo a retirarse, pendiente por paz y salvo`}
            style={{
                display: 'inline-flex', alignItems: 'center', gap: 3, marginLeft: 6, padding: '1px 6px', borderRadius: 999,
                fontSize: 10.5, fontWeight: 700, lineHeight: 1.4, whiteSpace: 'nowrap', verticalAlign: 'middle', textTransform: 'none',
                ...(inicio ? { marginLeft: 0, marginRight: 6 } : {}),
                color: 'var(--danger)', border: '1px solid var(--danger)', background: 'color-mix(in srgb, var(--danger) 10%, transparent)'
            }}
        >
            <Ban size={10} strokeWidth={2.25} aria-hidden="true" />
            Inhabilitado
        </span>
    );
};

export default ChipInhabilitado;
