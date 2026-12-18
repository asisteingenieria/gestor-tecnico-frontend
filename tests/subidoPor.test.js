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

test('a quién le toca subir el horario (§158)', async () => {
    const { textoDebeSubir } = await import('../src/utils/subidoPor.js');
    const jefe = { gestor_nombre: 'MAYRA BARBOSA', gestor_cargo: 'JEFE DE OPERACIONES', gestor_vigente: 1 };
    assert.equal(textoDebeSubir(jefe, 0, 7), null);
    assert.deepEqual(textoDebeSubir(jefe, 7, 7), { texto: 'Sin horario · le toca a MAYRA BARBOSA (JEFE DE OPERACIONES)', alerta: false });
    assert.equal(textoDebeSubir(jefe, 2, 7).texto, 'Faltan 2 días · le toca a MAYRA BARBOSA (JEFE DE OPERACIONES)');
    assert.equal(textoDebeSubir({ ...jefe, gestor_vigente: 0 }, 1, 7).texto, 'Falta 1 día · le toca a MAYRA BARBOSA, que está retirado: revisar jefe');
    assert.deepEqual(textoDebeSubir({}, 7, 7), { texto: 'Sin horario · sin jefe asignado, revisar en RRHH', alerta: true });
});
