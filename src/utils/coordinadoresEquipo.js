import { nombrePropio } from './formatoRRHH';

// Filtro "Coordinador" de Equipo Hoy e Histórico (backend asistencia.md §142): el coordinador ve su equipo y el resto de
// su centro de costo, y elige ver solo el equipo de uno de los coordinadores que lo comparten. Cada fila trae
// `coordinador_id`/`coordinador` (su jefe inmediato); la de su propio equipo trae `jefe_inmediato` en null.
export const SIN_COORDINADOR = 'ninguno';

const esMia = (e) => e.coordinador_id != null && !e.jefe_inmediato;

/** Opciones [{ valor, texto, n }]: "Mi equipo" primero, luego los demás por nombre y "Sin coordinador" al final. */
export function opcionesCoordinador(empleados) {
    const mapa = new Map();
    for (const e of empleados) {
        const valor = e.coordinador_id != null ? String(e.coordinador_id) : SIN_COORDINADOR;
        const previa = mapa.get(valor);
        if (previa) { previa.n += 1; continue; }
        mapa.set(valor, {
            valor,
            texto: valor === SIN_COORDINADOR ? 'Sin coordinador' : esMia(e) ? 'Mi equipo' : nombrePropio(e.coordinador || 'Coordinador'),
            mio: esMia(e),
            n: 1
        });
    }
    return [...mapa.values()].sort((a, b) => (b.mio - a.mio)
        || ((a.valor === SIN_COORDINADOR) - (b.valor === SIN_COORDINADOR))
        || a.texto.localeCompare(b.texto));
}

export function coincideCoordinador(e, valor) {
    if (!valor) return true;
    return (e.coordinador_id != null ? String(e.coordinador_id) : SIN_COORDINADOR) === valor;
}
