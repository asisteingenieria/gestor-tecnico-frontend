import React from 'react';
import { ACCIONES_RM } from './redMaestraUtils';

/** Distintivo de la acción en la Red Maestra de un retiro o un ingreso: Falta acción / En trámite / Hecha (§74). */
const AccionRM = ({ accion, titulo }) => {
    const a = ACCIONES_RM[accion];
    if (!a) return <span className="ai-muted">—</span>;
    return (
        <span className={`ai-badge ${a.clase}`} title={titulo} style={{ whiteSpace: 'nowrap' }}>
            <span className="ai-dot" />{a.texto}
        </span>
    );
};

export default AccionRM;
