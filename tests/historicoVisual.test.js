// Etiquetas de los días y resumen de semanas cerradas del histórico (asistencia.md §106).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    estadoVisual, textoQueCabe, anchoNecesario, resumenSemanaCerrada, minimoEjePuntualidad, nombreMes, moverMes, mesesHasta, novedadCorta
} from '../src/utils/historicoVisual.js';

const HOY = '2026-12-03';

test('etiquetas de cada estado, completas y abreviadas', () => {
    assert.deepEqual(pick(estadoVisual({ estado: 'finalizada', minutos_tarde: 0 })), ['puntual', 'Puntual', 'Punt.']);
    assert.deepEqual(pick(estadoVisual({ estado: 'finalizada', minutos_tarde: 3 })), ['tarde', 'Tarde', 'Tarde']);
    assert.deepEqual(pick(estadoVisual({ estado: 'ausente' })), ['ausente', 'Ausente', 'Aus.']);
    assert.deepEqual(pick(estadoVisual({ estado: 'descanso' })), ['descanso', 'Descanso', 'Desc.']);
    assert.deepEqual(pick(estadoVisual({ estado: 'descanso', libre: true })), ['libre', 'Libre', 'Libre']);
    assert.deepEqual(pick(estadoVisual({ estado: 'pendiente' })), ['pendiente', 'Sin cerrar', 'S/C']);
    assert.deepEqual(pick(estadoVisual(null)), ['vacio', '—', '—']);
    assert.deepEqual(pick(estadoVisual({ estado: 'programado', novedad_asistencia: { tipo: 'cambio_turno', id: 4 } })), ['cambio', 'Cambio', 'Camb.']);
    assert.deepEqual(pick(estadoVisual({ estado: 'programado', novedad_asistencia: { tipo: 'libre', id: 5 } })), ['libre', 'Libre', 'Libre']);
});

test('novedades de RRHH por tipo', () => {
    assert.deepEqual(novedadCorta('INCAPACIDADES ORIGEN COMUN 1-2 DIAS'), { completo: 'Incapacidad', abreviado: 'Incap.' });
    assert.deepEqual(novedadCorta('Vacaciones'), { completo: 'Vacaciones', abreviado: 'Vac.' });
    assert.deepEqual(novedadCorta('Licencia no remunerada'), { completo: 'Licencia', abreviado: 'Lic.' });
    assert.deepEqual(novedadCorta('Suspensión'), { completo: 'Suspensión', abreviado: 'Susp.' });
    assert.deepEqual(novedadCorta('Día de la familia'), { completo: 'Novedad', abreviado: 'Nov.' });
});

test('trabajado con cambio de turno y en turno', () => {
    const v = estadoVisual({ estado: 'finalizada', minutos_tarde: 0, novedad_asistencia: { tipo: 'cambio_turno', id: 2 } });
    assert.equal(v.conCambio, true);
    assert.equal(v.completo, 'Puntual ⇄');
    assert.equal(v.abreviado, 'Punt. ⇄');
    assert.deepEqual(pick(estadoVisual({ estado: 'en_curso', minutos_tarde: 0 })), ['turno', 'En turno', 'Turno']);
    assert.equal(estadoVisual({ estado: 'en_pausa', minutos_tarde: 2 }).abreviado, '▲ Turno');
});

test('el texto completo solo si cabe; nunca se corta', () => {
    assert.equal(anchoNecesario('Puntual'), 64);
    assert.ok(anchoNecesario('Incapacidad') >= 72);
    const incap = estadoVisual({ estado: 'novedad', novedad: { tipo: 'Incapacidad general' } });
    assert.equal(textoQueCabe(incap, 66), 'Incap.');
    assert.equal(textoQueCabe(incap, 80), 'Incapacidad');
    assert.equal(textoQueCabe(estadoVisual({ estado: 'finalizada', minutos_tarde: 0 }), 38), 'Punt.');
    assert.equal(textoQueCabe(estadoVisual({ estado: 'finalizada', minutos_tarde: 0 }), 64), 'Puntual');
});

const dia = (fecha, estado, extra = {}) => ({ fecha, estado, minutos_tarde: 0, ...extra });

test('semana cerrada: lo más grave manda y ausencias con tardes van en dos líneas', () => {
    const semana = [
        dia('2026-11-23', 'finalizada'), dia('2026-11-24', 'ausente'), dia('2026-11-25', 'ausente'),
        dia('2026-11-26', 'finalizada', { minutos_tarde: 4 }), dia('2026-11-27', 'finalizada'), dia('2026-11-29', 'descanso')
    ];
    const r = resumenSemanaCerrada(semana, HOY, false);
    assert.equal(r.estilo, 'ausente');
    assert.deepEqual(r.lineas, ['2 aus.', '1 tarde']);

    const soloTarde = resumenSemanaCerrada([dia('2026-11-23', 'finalizada', { minutos_tarde: 1 }), dia('2026-11-24', 'finalizada')], HOY, false);
    assert.deepEqual([soloTarde.estilo, soloTarde.lineas], ['tarde', ['1 tarde']]);

    const puntual = resumenSemanaCerrada([dia('2026-11-23', 'finalizada'), dia('2026-11-24', 'finalizada'), dia('2026-11-29', 'descanso')], HOY, false);
    assert.deepEqual([puntual.estilo, puntual.lineas], ['puntual', ['2 punt.']]);

    const desc = resumenSemanaCerrada([dia('2026-11-29', 'descanso')], HOY, false);
    assert.deepEqual([desc.estilo, desc.lineas], ['descanso', ['1 desc.']]);
});

test('semana cerrada de novedades: abreviatura del tipo si es uno solo', () => {
    const incap = Array.from({ length: 7 }, (_, i) => dia(`2026-11-${16 + i}`, 'novedad', { novedad: { tipo: 'Incapacidad general' } }));
    assert.deepEqual(resumenSemanaCerrada(incap, HOY, false).lineas, ['7 incap.']);
    const mezcla = [dia('2026-11-16', 'novedad', { novedad: { tipo: 'Incapacidad' } }), dia('2026-11-17', 'novedad', { novedad: { tipo: 'Vacaciones' } })];
    assert.deepEqual(resumenSemanaCerrada(mezcla, HOY, false).lineas, ['2 nov.']);
});

test('semana que no ha llegado: guion o sus programados; sin días, guion', () => {
    assert.deepEqual(resumenSemanaCerrada([], HOY, true).lineas, ['—']);
    const prog = resumenSemanaCerrada([dia('2026-12-08', 'programado', { novedad_asistencia: { tipo: 'cambio_turno', id: 1 } })], HOY, true);
    assert.deepEqual([prog.estilo, prog.lineas], ['cambio', ['1 prog.']]);
    assert.deepEqual(resumenSemanaCerrada([], HOY, false).lineas, ['—']);
});

test('eje de la línea de puntualidad', () => {
    assert.equal(minimoEjePuntualidad([100, 80, null, 95]), 70);
    assert.equal(minimoEjePuntualidad([5]), 0);
    assert.equal(minimoEjePuntualidad([null]), 0);
    assert.equal(minimoEjePuntualidad([100]), 90);
});

test('meses en español, sin depender del navegador', () => {
    assert.equal(nombreMes('2026-11'), 'Noviembre 2026');
    assert.equal(moverMes('2026-01', -1), '2025-12');
    assert.equal(moverMes('2026-12', 1), '2027-01');
    assert.deepEqual(mesesHasta('2026-02', 3), ['2026-02', '2026-01', '2025-12']);
});

function pick(v) {
    return [v.estilo, v.completo, v.abreviado];
}

test('totales de las personas filtradas: puntualidad "—" sin días trabajados', async () => {
    const { totalesDeEmpleados } = await import('../src/utils/historicoVisual.js');
    const t = totalesDeEmpleados([
        { dias_trabajados: 10, dias_puntuales: 9, ausencias: 1, dias_libre: 1, dias_descanso: 3 },
        { dias_trabajados: 0, dias_puntuales: 0, ausencias: 2 }
    ]);
    assert.equal(t.porcentaje_puntualidad, 90);
    assert.equal(t.ausencias, 3);
    assert.equal(t.dias_libre, 1);
    assert.equal(totalesDeEmpleados([{ dias_trabajados: 0 }]).porcentaje_puntualidad, null);
});

test('celda estrecha (38 px): texto mínimo, sin "⇄" y "▲ Tur."', () => {
    const conCambio = estadoVisual({ estado: 'finalizada', minutos_tarde: 0, novedad_asistencia: { tipo: 'cambio_turno', id: 2 } });
    assert.equal(textoQueCabe(conCambio, 34), 'Punt.');
    assert.equal(textoQueCabe(conCambio, 44), 'Punt. ⇄');
    assert.equal(textoQueCabe(estadoVisual({ estado: 'en_curso', minutos_tarde: 3 }), 34), '▲ Tur.');
    assert.equal(textoQueCabe(estadoVisual({ estado: 'ausente' }), 34), 'Aus.');
});
