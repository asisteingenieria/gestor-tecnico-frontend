import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatearMinutos, diaMes, textoCumplimiento } from '../src/utils/reporteHorasExtra.js';

test('formatearMinutos', () => {
    assert.equal(formatearMinutos(70), '1 h 10 min');
    assert.equal(formatearMinutos(120), '2 h');
    assert.equal(formatearMinutos(45), '45 min');
    assert.equal(formatearMinutos(null), '0 min');
});

test('diaMes', () => assert.equal(diaMes('2026-12-04'), '04/12'));

test('textoCumplimiento dice cuánto cumplió y su último registro', () => {
    assert.equal(textoCumplimiento({ estado: 'parcial', minutos_aprobados: 120, minutos_cumplidos: 70, ultimo_registro: '18:10:40' }),
        'Parcial · 1 h 10 min de 2 h · último registro 18:10:40');
    assert.equal(textoCumplimiento({ estado: 'no_cumplio', minutos_aprobados: 60, minutos_cumplidos: 0, ultimo_registro: '17:00:05' }),
        'No cumplió · 1 h · último registro 17:00:05');
    assert.equal(textoCumplimiento({ estado: 'no_cumplio', minutos_aprobados: 60, minutos_cumplidos: 0, ultimo_registro: null }),
        'No cumplió · 1 h · sin registros ese día');
    assert.equal(textoCumplimiento({ estado: 'programada', minutos_aprobados: 90, minutos_cumplidos: 0, ultimo_registro: null }),
        'Programada · 1 h 30 min');
});
