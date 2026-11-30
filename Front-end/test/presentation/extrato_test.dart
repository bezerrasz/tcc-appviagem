import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:test_tcc/core/utils/periodo.dart';
import 'package:test_tcc/data/datasources/auth_remote_datasource.dart';
import 'package:test_tcc/data/datasources/token_storage.dart';
import 'package:test_tcc/data/repositories/auth_repository_impl.dart';
import 'package:test_tcc/domain/entities/extrato.dart';
import 'package:test_tcc/presentation/controllers/extrato_controller.dart';
import 'package:test_tcc/presentation/pages/extrato/extrato_page.dart';

import '../helpers/fake_api.dart';

const _resposta = {
  'de': '2026-11-01T03:00:00.000Z',
  'ate': '2026-12-01T03:00:00.000Z',
  'totalGasto': 13.66,
  'totalGanho': 6.83,
  'quantidade': 3,
  'movimentos': [
    {
      'tipo': 'recebimento',
      'data': '2026-11-27T18:00:00.000Z',
      'valor': 6.83,
      'idCarona': 10,
      'destino': 'Campus',
      'grupoNome': 'Turma',
      'pessoa': 'Bruno',
    },
    {
      'tipo': 'parte_motorista',
      'data': '2026-11-27T17:50:00.000Z',
      'valor': 6.83,
      'idCarona': 10,
      'destino': 'Campus',
      'grupoNome': 'Turma',
      'pessoa': null,
    },
    {
      'tipo': 'pagamento',
      'data': '2026-11-20T12:00:00.000Z',
      'valor': 6.83,
      'idCarona': 8,
      'destino': 'Centro',
      'grupoNome': 'Turma',
      'pessoa': 'Ana',
    },
    // Tipo desconhecido (versão futura da API): ignorado sem quebrar.
    {'tipo': 'outro', 'data': '2026-11-20T12:00:00.000Z', 'valor': 1, 'idCarona': 1},
  ],
};

void main() {
  late FakeApi api;
  late ExtratoController c;

  setUp(() {
    api = FakeApi()..on('GET /usuarios/me/extrato', const RespostaFake(200, _resposta));
    final repo = AuthRepositoryImpl(
      AuthRemoteDatasource(tokenStorage: TokenStorage()..save('t'), dio: api.dio()),
    );
    c = ExtratoController(repo: repo, agora: () => DateTime(2026, 11, 27, 10));
  });

  test('começa no mês atual e manda o período em UTC', () async {
    await c.carregar();
    expect(c.periodo, PeriodoExtrato.mes);
    final q = api.recebidas.single.queryParameters;
    expect(DateTime.parse(q['de'] as String), DateTime(2026, 11, 1).toUtc());
    expect(DateTime.parse(q['ate'] as String), DateTime(2026, 12, 1).toUtc());
    expect(c.extrato!.totalGasto, 13.66);
    expect(c.extrato!.totalGanho, 6.83);
    expect(c.extrato!.movimentos, hasLength(3), reason: 'tipo desconhecido ignorado');
  });

  test('semana, ano e intervalo escolhido mudam o período pedido', () async {
    await c.escolherPeriodo(PeriodoExtrato.semana);
    expect(c.inicio, DateTime(2026, 11, 23));
    expect(c.fim, DateTime(2026, 11, 29));
    await c.escolherPeriodo(PeriodoExtrato.ano);
    expect(c.inicio, DateTime(2026));
    expect(c.fim, DateTime(2026, 12, 31));
    // Datas invertidas são reordenadas.
    await c.escolherIntervalo(DateTime(2026, 10, 31), DateTime(2026, 10, 1));
    expect(c.periodo, PeriodoExtrato.personalizado);
    expect(c.inicio, DateTime(2026, 10, 1));
    expect(c.fim, DateTime(2026, 10, 31));
    expect(api.recebidas, hasLength(3));
  });

  test('filtro de gastos e ganhos', () async {
    await c.carregar();
    c.escolherFiltro(FiltroMovimento.gastos);
    expect(c.movimentos.map((m) => m.tipo),
        [TipoMovimento.parteMotorista, TipoMovimento.pagamento]);
    c.escolherFiltro(FiltroMovimento.ganhos);
    expect(c.movimentos.map((m) => m.tipo), [TipoMovimento.recebimento]);
  });

  Future<void> abrir(WidgetTester tester, {required bool recebeCaronas}) async {
    await tester.runAsync(c.carregar);
    await tester.pumpWidget(
      ChangeNotifierProvider<ExtratoController>.value(
        value: c,
        child: MaterialApp(home: ExtratoPage(recebeCaronas: recebeCaronas)),
      ),
    );
    await tester.pump();
  }

  testWidgets('passageiro vê só quanto gastou', (tester) async {
    await abrir(tester, recebeCaronas: false);
    expect(find.text('Saída'), findsOneWidget);
    expect(find.text('Entrada'), findsNothing);
    expect(find.text('Gastos'), findsNothing, reason: 'sem filtro gastos/ganhos');
    expect(find.text('01/11/2026 a 30/11/2026'), findsOneWidget);
  });

  testWidgets('motorista/ambos vê gastos, ganhos e o filtro', (tester) async {
    await abrir(tester, recebeCaronas: true);
    expect(find.text('Saída'), findsOneWidget);
    expect(find.text('Entrada'), findsOneWidget);
    expect(find.text('Gastos'), findsOneWidget);
    expect(find.text('Ganhos'), findsOneWidget);
    expect(find.text('Pix recebido'), findsOneWidget);
    expect(find.text('Sua parte como motorista'), findsOneWidget);

    await tester.tap(find.text('Ganhos'));
    await tester.pump();
    expect(find.text('Pix pago'), findsNothing);
    expect(find.text('Pix recebido'), findsOneWidget);
  });
}
