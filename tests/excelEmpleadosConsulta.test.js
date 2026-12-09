import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoDe, filasExcel, nombreArchivo, ENCABEZADOS } from '../src/utils/excelEmpleadosConsulta.js';

test('estado activo/retirado', () => {
    assert.equal(estadoDe('activo'), 'Activo');
    assert.equal(estadoDe('periodo_prueba'), 'Activo');
    assert.equal(estadoDe('suspendido'), 'Activo');
    assert.equal(estadoDe('retirado'), 'Retirado');
    assert.equal(estadoDe('inactivo'), 'Retirado');
    assert.equal(estadoDe(null), 'Sin contrato');
});

test('filas con solo las siete columnas, en el orden recibido', () => {
    const filas = filasExcel([
        { numero_identificacion: '222', nombre_completo: 'LUIS PAZ', estado_contrato_nombre: 'retirado', campania_nombre: null, cargo_nombre: 'Agente call center', area_nombre: 'OPERACIONES', centro_costo_nombre: 'CBAT OUTBOUND', salario: 1 },
        { numero_identificacion: 111, nombre_completo: ' ANA RUIZ ', estado_contrato_nombre: 'activo', campania_nombre: 'T&T' }
    ]);
    assert.deepEqual(filas, [
        { 'Número de cédula': '222', 'Nombre completo': 'LUIS PAZ', 'Estado': 'Retirado', 'Campaña': '', 'Cargo': 'Agente call center', 'Área': 'OPERACIONES', 'Centro de costo': 'CBAT OUTBOUND' },
        { 'Número de cédula': '111', 'Nombre completo': 'ANA RUIZ', 'Estado': 'Activo', 'Campaña': 'T&T', 'Cargo': '', 'Área': '', 'Centro de costo': '' }
    ]);
    assert.deepEqual(Object.keys(filas[0]), ENCABEZADOS);
});

test('nombre del archivo con el día de Bogotá', () => {
    assert.equal(nombreArchivo(new Date('2026-12-10T03:00:00Z')), 'empleados_2026-12-09.xlsx');
});

test('filtrarPorRango por día, con extremos opcionales', async () => {
    const { filtrarPorRango } = await import('../src/utils/excelEmpleadosConsulta.js');
    const lista = [{ d: '2026-11-01' }, { d: '2026-11-15' }, { d: null }, { d: '2026-12-01' }];
    const dia = (e) => e.d;
    assert.equal(filtrarPorRango(lista, dia, '', ''), lista);
    assert.deepEqual(filtrarPorRango(lista, dia, '2026-11-01', '2026-11-15').map((e) => e.d), ['2026-11-01', '2026-11-15']);
    assert.deepEqual(filtrarPorRango(lista, dia, '2026-11-10', '').map((e) => e.d), ['2026-11-15', '2026-12-01']);
    assert.deepEqual(filtrarPorRango(lista, dia, '', '2026-11-01').map((e) => e.d), ['2026-11-01']);
});
