// Quién subió los horarios de una persona en la semana que se ve (asistencia.md §157). Puro, sin React.
// Cada horario trae `asignado_por` (nombre de quien lo asignó o cargó la malla, migración 115) y `asignado_en`.
// Los anteriores a la 115 no tienen autor: cuentan como "Sin registro".

export const SIN_REGISTRO = 'Sin registro';

const nombreAutor = (h) => {
    const n = String(h?.asignado_por ?? '').trim();
    return n || SIN_REGISTRO;
};

/**
 * Autores de los horarios de una persona: [{ nombre, dias, ultimo }], primero quien subió más días
 * (y, a igualdad, el más reciente). `ultimo` = asignado_en más reciente de ese autor (ISO) o null.
 */
export function autoresDeHorarios(horarios = []) {
    const porNombre = new Map();
    for (const h of horarios) {
        if (!h) continue;
        const nombre = nombreAutor(h);
        const actual = porNombre.get(nombre) ?? { nombre, dias: 0, ultimo: null };
        actual.dias += 1;
        const en = h.asignado_en ? new Date(h.asignado_en).toISOString() : null;
        if (en && (!actual.ultimo || en > actual.ultimo)) actual.ultimo = en;
        porNombre.set(nombre, actual);
    }
    return [...porNombre.values()].sort((a, b) =>
        b.dias - a.dias || String(b.ultimo ?? '').localeCompare(String(a.ultimo ?? '')) || a.nombre.localeCompare(b.nombre));
}

/** Texto corto bajo el nombre: "Subió: Ana Pérez" · "Subió: Ana Pérez y Luis Gómez" · "Subió: Ana Pérez (+2)". */
export function textoSubidoPor(autores) {
    if (!autores?.length) return '';
    if (autores.length === 1) return `Subió: ${autores[0].nombre}`;
    if (autores.length === 2) return `Subió: ${autores[0].nombre} y ${autores[1].nombre}`;
    return `Subió: ${autores[0].nombre} (+${autores.length - 1})`;
}

/** Detalle para el title: una línea por autor con sus días. */
export function detalleSubidoPor(autores) {
    return (autores ?? []).map((a) => `${a.nombre}: ${a.dias} día${a.dias === 1 ? '' : 's'}`).join('\n');
}

/**
 * A quién le toca subir el horario de una persona sin horario en algún día de la semana (§158): quien gestiona su
 * asistencia (gestor_nombre, la regla gestorDe del backend: jefe de área, salvo gestor asignado, Jefe de Backoffice o
 * Director de Formación). Mismo criterio que el Excel de "¿Quién no tiene horario?" (§132). `faltan` = días sin
 * horario de los `total` que se ven. null si no le falta ninguno.
 */
export function textoDebeSubir(empleado, faltan, total) {
    if (!faltan) return null;
    const cuantos = faltan >= total ? 'Sin horario' : (faltan === 1 ? 'Falta 1 día' : `Faltan ${faltan} días`);
    const nombre = String(empleado?.gestor_nombre ?? '').trim();
    if (!nombre) return { texto: `${cuantos} · sin jefe asignado, revisar en RRHH`, alerta: true };
    if (empleado.gestor_vigente === false || empleado.gestor_vigente === 0) {
        return { texto: `${cuantos} · le toca a ${nombre}, que está retirado: revisar jefe`, alerta: true };
    }
    const cargo = empleado.gestor_cargo ? ` (${empleado.gestor_cargo})` : '';
    return { texto: `${cuantos} · le toca a ${nombre}${cargo}`, alerta: false };
}
