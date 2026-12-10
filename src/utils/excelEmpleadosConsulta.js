// Excel de la consulta de empleados del admin (claude/modulo recursoshumanos.md §72): descarga exactamente lo
// que la tabla muestra con los filtros aplicados (búsqueda, campaña, estado, cargo, fecha de registro, de ingreso,
// de retiro…), en el mismo orden, con siete columnas: cédula, nombre completo, estado, campaña, cargo, área y centro de costo.
// El nombre completo va con los apellidos primero, igual que la descarga de la Red Maestra (§73.3).

export const ENCABEZADOS = ['Número de cédula', 'Nombre completo', 'Estado', 'Campaña', 'Cargo', 'Área', 'Centro de costo'];

// Activo = contrato vigente (activo, periodo de prueba o suspendido); Retirado = retirado o inactivo.
export function estadoDe(estadoContrato) {
    if (['retirado', 'inactivo'].includes(estadoContrato)) return 'Retirado';
    if (['activo', 'periodo_prueba', 'suspendido'].includes(estadoContrato)) return 'Activo';
    return 'Sin contrato';
}

const texto = (v) => (v === null || v === undefined ? '' : String(v).trim());

/** Nombre completo apellidos primero (primer apellido, segundo apellido, primer nombre, segundo nombre), como la RM. */
export function nombreApellidosPrimero(e) {
    const partes = [e.primer_apellido, e.segundo_apellido, e.primer_nombre, e.segundo_nombre].map(texto).filter(Boolean);
    return partes.length ? partes.join(' ') : texto(e.nombre_completo);
}

/** Empleados de GET /users-company (ya filtrados y ordenados) → filas del Excel. */
export function filasExcel(empleados) {
    return (empleados || []).map((e) => ({
        'Número de cédula': texto(e.numero_identificacion),
        'Nombre completo': nombreApellidosPrimero(e),
        'Estado': estadoDe(e.estado_contrato_nombre),
        'Campaña': texto(e.campania_nombre),
        'Cargo': texto(e.cargo_nombre),
        'Área': texto(e.area_nombre),
        'Centro de costo': texto(e.centro_costo_nombre)
    }));
}

/**
 * Empleados cuyo día (`diaDe(e)` → 'AAAA-MM-DD' o null) cae entre `desde` y `hasta`, ambos incluidos y opcionales.
 * Sin ninguna de las dos devuelve la lista tal cual; con alguna, quien no tiene día queda fuera.
 */
export function filtrarPorRango(empleados, diaDe, desde, hasta) {
    if (!desde && !hasta) return empleados;
    return empleados.filter((e) => {
        const dia = diaDe(e);
        return Boolean(dia) && (!desde || dia >= desde) && (!hasta || dia <= hasta);
    });
}

/** empleados_<AAAA-MM-DD>.xlsx con la fecha de hoy en Bogotá. */
export function nombreArchivo(ahora = new Date()) {
    return `empleados_${ahora.toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })}.xlsx`;
}

/** Escribe el libro con la hoja "Empleados" y lo descarga en el navegador. */
export async function descargarExcel(empleados) {
    const XLSX = await import('xlsx');
    const libro = XLSX.utils.book_new();
    const hoja = XLSX.utils.json_to_sheet(filasExcel(empleados), { header: ENCABEZADOS });
    hoja['!cols'] = [{ wch: 18 }, { wch: 40 }, { wch: 14 }, { wch: 28 }, { wch: 32 }, { wch: 24 }, { wch: 30 }];
    if (hoja['!ref']) hoja['!autofilter'] = { ref: hoja['!ref'] };
    XLSX.utils.book_append_sheet(libro, hoja, 'Empleados');
    XLSX.writeFile(libro, nombreArchivo());
}
