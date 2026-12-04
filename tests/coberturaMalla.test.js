// Textos de la alerta de personas sin horario después de cargar la malla (asistencia.md §110).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fechaCorta, diasDelRango, textoDiasSinHorario } from '../src/utils/coberturaMalla.js';

test('fecha corta en español', () => {
    assert.equal(fechaCorta('2026-12-07'), 'lun 7 dic');
    assert.equal(fechaCorta('2026-12-13'), 'dom 13 dic');
});

test('días del rango de la malla', () => {
    assert.equal(diasDelRango('2026-12-07', '2026-12-13'), 7);
    assert.equal(diasDelRango('2026-12-07', '2026-12-07'), 1);
    assert.equal(diasDelRango(null, null), 0);
});

test('texto de los días sin horario', () => {
    const semana = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
    assert.equal(textoDiasSinHorario(semana, 7), 'Todos los días de la malla (7)');
    assert.equal(textoDiasSinHorario(['2026-12-09'], 7), 'mié 9 dic');
    assert.equal(textoDiasSinHorario(semana.slice(0, 6), 7), 'lun 7 dic, mar 8 dic, mié 9 dic, jue 10 dic y 2 días más');
});
