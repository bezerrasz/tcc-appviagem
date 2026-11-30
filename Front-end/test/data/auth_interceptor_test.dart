import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:test_tcc/data/datasources/chat_remote_datasource.dart';
import 'package:test_tcc/data/datasources/token_storage.dart';
import 'package:test_tcc/domain/failures/grupo_failure.dart';

import '../helpers/fake_api.dart';

void main() {
  late FakeApi api;
  late TokenStorage storage;
  late ChatRemoteDatasource chat;

  setUp(() {
    api = FakeApi();
    storage = TokenStorage()..save('token-1');
    chat = ChatRemoteDatasource(tokenStorage: storage, dio: api.dio());
  });

  test('envia o token no header', () async {
    api.on('GET /grupos/1/membros', const RespostaFake(200, []));
    await chat.listarMembros(1);
    expect(api.recebidas.single.headers['Authorization'], 'Bearer token-1');
  });

  test('401 com o token atual derruba a sessão e explica o motivo', () async {
    api.on('GET /grupos/1/membros', const RespostaFake(401, {
      'error': 'UNAUTHENTICATED',
      'message': 'Token expirado.',
    }));
    var avisos = 0;
    storage.sessaoExpirada.listen((_) => avisos++);

    await expectLater(
      chat.listarMembros(1),
      throwsA(isA<GrupoOperationFailure>().having(
        (f) => f.message,
        'message',
        contains('sessão expirou'),
      )),
    );
    await Future<void>.delayed(Duration.zero);
    expect(storage.read(), isNull);
    expect(avisos, 1);
  });

  test('401 de um token antigo não desloga quem já entrou de novo', () async {
    api.rotas['GET /grupos/1/membros'] = (req) {
      // Durante a requisição o usuário fez um novo login.
      storage.save('token-2');
      return const RespostaFake(401, {'error': 'UNAUTHENTICATED'});
    };
    var avisos = 0;
    storage.sessaoExpirada.listen((_) => avisos++);
    await expectLater(chat.listarMembros(1), throwsA(isA<GrupoFailure>()));
    await Future<void>.delayed(Duration.zero);
    expect(storage.read(), 'token-2');
    expect(avisos, 0);
  });

  test('erro do servidor com mensagem não aparece como "sem conexão"', () async {
    api.on('POST /grupos/1/membros', const RespostaFake(429, {
      'error': 'RATE_LIMIT',
      'message': 'Muitas requisições deste IP.',
    }));
    await expectLater(
      chat.adicionarMembro(1, 2),
      throwsA(isA<GrupoOperationFailure>().having(
        (f) => f.message,
        'message',
        'Muitas requisições deste IP.',
      )),
    );
  });

  group('persistência do token', () {
    test('salva, recarrega e limpa', () async {
      SharedPreferences.setMockInitialValues({});
      final a = TokenStorage();
      await a.carregar();
      a.save('abc');
      final b = TokenStorage();
      await b.carregar();
      expect(b.read(), 'abc');
      b.clear();
      final c = TokenStorage();
      await c.carregar();
      expect(c.read(), isNull);
    });
  });
}
