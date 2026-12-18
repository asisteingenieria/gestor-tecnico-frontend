// Quién subió los horarios de cada persona en la grilla de Horarios (asistencia.md §157).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoresDeHorarios, textoSubidoPor, detalleSubidoPor, SIN_REGISTRO } from '../src/utils/subidoPor.js';

const h = (asignado_por, asignado_en = null) => ({ asignado_por, asignado_en });

test('un solo autor', () => {
    const autores = autoresDeHorarios([h('Geraldin Rojas', '2026-12-10T15:00:00Z'), h('Geraldin Rojas', '2026-12-11T15:00:00Z')]);
    assert.deepEqual(autores, [{ nombre: 'Geraldin Rojas', dias: 2, ultimo: '2026-12-11T15:00:00.000Z' }]);
    assert.equal(textoSubidoPor(autores), 'Subió: Geraldin Rojas');
});

test('varios autores: primero quien subió más días', () => {
    const autores = autoresDeHorarios([h('Workforce'), h('Mayra Barbosa'), h('Mayra Barbosa'), h('Mayra Barbosa')]);
    assert.equal(autores[0].nombre, 'Mayra Barbosa');
    assert.equal(textoSubidoPor(autores), 'Subió: Mayra Barbosa y Workforce');
    assert.equal(detalleSubidoPor(autores), 'Mayra Barbosa: 3 días\nWorkforce: 1 día');
    assert.equal(textoSubidoPor([...autores, { nombre: 'Otro', dias: 1 }]), 'Subió: Mayra Barbosa (+2)');
});

test('sin autor (antes de la 115) y sin horarios', () => {
    assert.equal(autoresDeHorarios([h(null), h('  ')])[0].nombre, SIN_REGISTRO);
    assert.deepEqual(autoresDeHorarios([]), []);
    assert.equal(textoSubidoPor([]), '');
});
