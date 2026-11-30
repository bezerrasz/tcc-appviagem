import 'package:flutter_test/flutter_test.dart';
import 'package:test_tcc/data/datasources/carona_remote_datasource.dart';
import 'package:test_tcc/data/datasources/token_storage.dart';
import 'package:test_tcc/data/repositories/carona_repository_impl.dart';
import 'package:test_tcc/presentation/controllers/carona_controller.dart';
import 'package:test_tcc/presentation/controllers/carona_detalhe_controller.dart';

import '../helpers/fake_api.dart';

void main() {
  late FakeApi api;
  late CaronaRepositoryImpl repo;

  setUp(() {
    api = FakeApi();
    repo = CaronaRepositoryImpl(
      CaronaRemoteDatasource(tokenStorage: TokenStorage(), dio: api.dio()),
    );
  });

  group('pedir vaga', () {
    Future<CaronaDetalheController> abrir({required bool podeSerPassageiro}) async {
      api.on('GET /caronas/5', RespostaFake(200, caronaDetalheJson()));
      final c = CaronaDetalheController(
        repo: repo,
        idCarona: 5,
        currentUserId: 1,
        podeSerPassageiro: podeSerPassageiro,
      );
      await c.iniciar();
      return c;
    }

    test('passageiro pode pedir vaga numa carona aberta', () async {
      final c = await abrir(podeSerPassageiro: true);
      expect(c.podePedir, isTrue);
    });

    test('conta só de motorista não vê o botão de pedir', () async {
      final c = await abrir(podeSerPassageiro: false);
      expect(c.podePedir, isFalse);
    });

    test('o próprio motorista não pede a carona', () async {
      api.on('GET /caronas/5', RespostaFake(200, caronaDetalheJson(idMotorista: 1)));
      final c = CaronaDetalheController(repo: repo, idCarona: 5, currentUserId: 1);
      await c.iniciar();
      expect(c.podePedir, isFalse);
      expect(c.podeConcluir, isTrue);
    });
  });

  group('concluir exige passageiro aprovado', () {
    Future<CaronaDetalheController> abrirComPassageiros(
      List<Map<String, dynamic>> passageiros,
    ) async {
      api.on('GET /caronas/5', RespostaFake(200, caronaDetalheJson(
        idMotorista: 1,
        passageiros: passageiros,
      )));
      final c = CaronaDetalheController(repo: repo, idCarona: 5, currentUserId: 1);
      await c.iniciar();
      return c;
    }

    test('sem passageiros', () async {
      final c = await abrirComPassageiros(const []);
      expect(c.temPassageiroAprovado, isFalse);
    });

    test('só pedidos pendentes ou recusados não contam', () async {
      final c = await abrirComPassageiros(const [
        {'idUsuario': 2, 'nome': 'A', 'status': 'pendente'},
        {'idUsuario': 3, 'nome': 'B', 'status': 'recusado'},
      ]);
      expect(c.temPassageiroAprovado, isFalse);
    });

    test('com um aprovado', () async {
      final c = await abrirComPassageiros(const [
        {'idUsuario': 2, 'nome': 'A', 'status': 'aprovado'},
      ]);
      expect(c.temPassageiroAprovado, isTrue);
    });
  });

  test('lê a parte do motorista no rateio', () async {
    api.on('GET /caronas/5', RespostaFake(200, {
      ...caronaDetalheJson(idMotorista: 1, status: 'concluida'),
      'custos': {
        'kmRodados': 30, 'valorLitro': 6, 'consumoMedio': 12, 'litros': 2.5,
        'combustivel': 15, 'taxaPorKm': 0.1, 'taxa': 3, 'taxaApp': 2.5,
        'total': 20.5, 'passageiros': 3, 'valorPorPassageiro': 6.83,
        'valorMotorista': 6.83,
      },
    }));
    final c = CaronaDetalheController(repo: repo, idCarona: 5, currentUserId: 1);
    await c.iniciar();
    expect(c.detalhe!.custos!.valorMotorista, 6.83);
    expect(c.detalhe!.custos!.valorPorPassageiro, 6.83);
  });

  test('logout esquece as caronas do usuário anterior', () async {
    api.on('GET /caronas', const RespostaFake(200, [
      {
        'idCarona': 1,
        'idGrupo': 2,
        'grupoNome': 'Turma',
        'status': 'aberta',
        'data': '2026-11-27T12:00:00.000Z',
        'papel': 'motorista',
        'ocupadas': 0,
      },
    ]));
    final lista = CaronaController(repo);
    await lista.carregar();
    expect(lista.caronas, hasLength(1));
    expect(lista.carregouUmaVez, isTrue);

    lista.limpar();
    expect(lista.caronas, isEmpty);
    expect(lista.carregouUmaVez, isFalse);
  });
}
