'use strict';

require('../helpers/setup');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calcularCustos } = require('../../utils/carona_custos');

test('sem km ou valor do litro nao ha custos', () => {
  assert.equal(calcularCustos({ kmRodados: null, valorLitro: 6, passageiros: 2 }), null);
  assert.equal(calcularCustos({ kmRodados: 10, valorLitro: undefined, passageiros: 2 }), null);
  assert.equal(calcularCustos({ kmRodados: 'abc', valorLitro: 6, passageiros: 2 }), null);
});

test('usa o consumo medio do carro e aplica a taxa reduzida ate R$ 20', () => {
  // 30 km / 12 km/L = 2,5 L * R$ 6 = R$ 15; manutencao 30 * 0,10 = R$ 3.
  const c = calcularCustos({ kmRodados: 30, valorLitro: 6, passageiros: 2, consumoMedio: 12 });
  assert.equal(c.consumoMedio, 12);
  assert.equal(c.combustivel, 15);
  assert.equal(c.taxa, 3);
  assert.equal(c.custoVeiculo, 18);
  assert.equal(c.taxaApp, 2.5);
  assert.equal(c.total, 20.5);
  assert.equal(c.valorPorPassageiro, 10.25);
});

test('taxa padrao quando o custo da viagem passa de R$ 20', () => {
  const c = calcularCustos({ kmRodados: 30, valorLitro: 6, passageiros: 2, consumoMedio: 10 });
  assert.equal(c.custoVeiculo, 21);
  assert.equal(c.taxaApp, 5);
  assert.equal(c.total, 26);
});

test('aceita DECIMAL vindo como string do MySQL', () => {
  const c = calcularCustos({ kmRodados: '30.00', valorLitro: '6.00', passageiros: 2, consumoMedio: '12' });
  assert.equal(c.total, 20.5);
});

test('consumo invalido ou ausente cai no padrao de 10 km/L', () => {
  for (const consumoMedio of [null, 0, -3, 'x']) {
    const c = calcularCustos({ kmRodados: 10, valorLitro: 5, passageiros: 1, consumoMedio });
    assert.equal(c.consumoMedio, 10);
  }
});

test('so o motorista (sem passageiro aprovado): nao ha valor por pessoa', () => {
  for (const passageiros of [0, 1]) {
    const c = calcularCustos({ kmRodados: 40, valorLitro: 6.2, passageiros, consumoMedio: 13 });
    assert.equal(c.total, 28.08);
    assert.equal(c.valorPorPassageiro, null, `passageiros=${passageiros}`);
  }
  const comUm = calcularCustos({ kmRodados: 40, valorLitro: 6.2, passageiros: 2, consumoMedio: 13 });
  assert.equal(comUm.valorPorPassageiro, 14.04);
});

test('o motorista absorve a sobra do arredondamento', () => {
  // 27,41 / 3 = 9,1366... -> 9,14 por pessoa. Os 2 passageiros pagam 18,28 e a
  // parte do motorista (que nao e cobrada) e o resto: nada se perde.
  const c = calcularCustos({ kmRodados: 33, valorLitro: 6.37, passageiros: 3, consumoMedio: 11 });
  assert.equal(c.total, 27.41);
  assert.equal(c.valorPorPassageiro, 9.14);
});
