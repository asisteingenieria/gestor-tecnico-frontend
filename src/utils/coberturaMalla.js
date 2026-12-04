// Textos de la alerta "personas sin horario" después de cargar la malla (asistencia.md §110). Lógica pura: la prueba
// tests/coberturaMalla.test.js.

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** 'AAAA-MM-DD' → "lun 7 dic", sin depender del idioma del navegador. */
export function fechaCorta(f) {
    const d = new Date(`${f}T00:00:00Z`);
    return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
}

/** Cuántos días cubre la malla (de `desde` a `hasta`, ambos incluidos). */
export function diasDelRango(desde, hasta) {
    if (!desde || !hasta) return 0;
    return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86400000) + 1;
}

/** "Todos los días de la malla (7)" o la lista de días ("lun 7 dic, mar 8 dic"); más de 5 se resumen. */
export function textoDiasSinHorario(fechas, totalDias) {
    if (fechas.length === totalDias && totalDias > 1) return `Todos los días de la malla (${totalDias})`;
    if (fechas.length <= 5) return fechas.map(fechaCorta).join(', ');
    return `${fechas.slice(0, 4).map(fechaCorta).join(', ')} y ${fechas.length - 4} días más`;
}
