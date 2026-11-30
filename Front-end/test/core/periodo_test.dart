import 'package:flutter_test/flutter_test.dart';
import 'package:test_tcc/core/utils/periodo.dart';

void main() {
  group('semana (segunda a domingo)', () {
    test('no meio da semana', () {
      // 27/11/2026 é sexta-feira.
      final r = intervaloDoPeriodo(PeriodoExtrato.semana, DateTime(2026, 11, 27, 15, 30));
      expect(r.de, DateTime(2026, 11, 23));
      expect(r.ate, DateTime(2026, 11, 30));
    });

    test('no domingo, ainda é a semana que começou na segunda', () {
      final r = intervaloDoPeriodo(PeriodoExtrato.semana, DateTime(2026, 11, 29, 23, 59));
      expect(r.de, DateTime(2026, 11, 23));
      expect(r.ate, DateTime(2026, 11, 30));
    });

    test('na segunda começa uma semana nova', () {
      final r = intervaloDoPeriodo(PeriodoExtrato.semana, DateTime(2026, 11, 30, 0, 1));
      expect(r.de, DateTime(2026, 11, 30));
      expect(r.ate, DateTime(2026, 12, 7));
    });

    test('semana que atravessa a virada do ano', () {
      final r = intervaloDoPeriodo(PeriodoExtrato.semana, DateTime(2027, 1, 1));
      expect(r.de, DateTime(2026, 12, 28));
      expect(r.ate, DateTime(2027, 1, 4));
    });
  });

  test('mês do calendário, inclusive dezembro', () {
    final nov = intervaloDoPeriodo(PeriodoExtrato.mes, DateTime(2026, 11, 27));
    expect(nov.de, DateTime(2026, 11, 1));
    expect(nov.ate, DateTime(2026, 12, 1));
    final dez = intervaloDoPeriodo(PeriodoExtrato.mes, DateTime(2026, 12, 31));
    expect(dez.ate, DateTime(2027, 1, 1));
  });

  test('ano do calendário', () {
    final r = intervaloDoPeriodo(PeriodoExtrato.ano, DateTime(2026, 6, 15));
    expect(r.de, DateTime(2026));
    expect(r.ate, DateTime(2027));
  });

  test('de um dia a outro inclui o último dia inteiro', () {
    final r = intervaloDeDias(DateTime(2026, 11, 10, 14), DateTime(2026, 11, 20, 9));
    expect(r.de, DateTime(2026, 11, 10));
    expect(r.ate, DateTime(2026, 11, 21));
  });
}
