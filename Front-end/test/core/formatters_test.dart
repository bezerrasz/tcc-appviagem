import 'package:flutter_test/flutter_test.dart';
import 'package:test_tcc/core/utils/formatters.dart';

void main() {
  group('parseQuilometragem', () {
    test('ponto com 3 dígitos é separador de milhar', () {
      expect(parseQuilometragem('1.500'), 1500);
      expect(parseQuilometragem('12.345'), 12345);
      expect(parseQuilometragem('1.234.567'), 1234567);
    });

    test('ponto ou vírgula decimal continuam funcionando', () {
      expect(parseQuilometragem('40.5'), 40.5);
      expect(parseQuilometragem('40,5'), 40.5);
      expect(parseQuilometragem('1.500,5'), 1500.5);
      expect(parseQuilometragem('1.25'), 1.25);
      expect(parseQuilometragem('30'), 30);
      expect(parseQuilometragem(' 30 km '), 30);
    });

    test('vazio ou inválido devolve null', () {
      expect(parseQuilometragem(''), isNull);
      expect(parseQuilometragem('abc'), isNull);
    });
  });

  group('parseMoeda', () {
    test('formato brasileiro e com ponto decimal', () {
      expect(parseMoeda('R\$ 1.234,56'), 1234.56);
      expect(parseMoeda('6,39'), 6.39);
      expect(parseMoeda('6.399'), 6.399); // preço do litro com 3 casas
    });
  });

  group('formatMoeda', () {
    test('milhar, centavos e negativo', () {
      expect(formatMoeda(1234.5), 'R\$ 1.234,50');
      expect(formatMoeda(0), 'R\$ 0,00');
      expect(formatMoeda(-2.5), '-R\$ 2,50');
      expect(formatMoeda(10.256), 'R\$ 10,26');
    });
  });
}
