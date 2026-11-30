import 'package:flutter_test/flutter_test.dart';
import 'package:test_tcc/data/datasources/auth_remote_datasource.dart';
import 'package:test_tcc/data/datasources/token_storage.dart';
import 'package:test_tcc/data/repositories/auth_repository_impl.dart';
import 'package:test_tcc/domain/usecases/atualizar_foto_perfil_usecase.dart';
import 'package:test_tcc/domain/usecases/atualizar_perfil_usecase.dart';
import 'package:test_tcc/domain/usecases/login_usecase.dart';
import 'package:test_tcc/domain/usecases/logout_usecase.dart';
import 'package:test_tcc/domain/usecases/register_usecase.dart';
import 'package:test_tcc/domain/usecases/restaurar_sessao_usecase.dart';
import 'package:test_tcc/presentation/controllers/auth_controller.dart';

import '../helpers/fake_api.dart';

void main() {
  late FakeApi api;
  late TokenStorage storage;

  AuthController criar() {
    final repo = AuthRepositoryImpl(
      AuthRemoteDatasource(tokenStorage: storage, dio: api.dio()),
    );
    return AuthController(
      loginUseCase: LoginUseCase(repo),
      registerUseCase: RegisterUseCase(repo),
      logoutUseCase: LogoutUseCase(storage),
      atualizarPerfilUseCase: AtualizarPerfilUseCase(repo),
      atualizarFotoPerfilUseCase: AtualizarFotoPerfilUseCase(repo),
      restaurarSessaoUseCase: RestaurarSessaoUseCase(repo, storage),
      sessaoExpirada: storage.sessaoExpirada,
    );
  }

  setUp(() {
    api = FakeApi();
    storage = TokenStorage();
  });

  group('restaurar sessão', () {
    test('sem token salvo vai direto para o login', () async {
      final auth = criar();
      expect(auth.restaurando, isFalse);
      await auth.restaurarSessao();
      expect(auth.isAuthenticated, isFalse);
      expect(api.recebidas, isEmpty);
    });

    test('com token válido entra sem pedir a senha', () async {
      storage.save('tok');
      api.on('GET /auth/me', RespostaFake(200, {
        'user': {'idUsuario': 7},
        'usuario': usuarioJson(id: 7, nome: 'Ana'),
      }));
      final auth = criar();
      expect(auth.restaurando, isTrue);
      await auth.restaurarSessao();
      expect(auth.restaurando, isFalse);
      expect(auth.currentUser?.idUsuario, 7);
      expect(auth.currentUser?.name, 'Ana');
    });

    test('token recusado limpa a sessão salva e mostra o login', () async {
      storage.save('vencido');
      api.on('GET /auth/me', const RespostaFake(401, {
        'error': 'UNAUTHENTICATED',
        'message': 'Token expirado.',
      }));
      final auth = criar();
      await auth.restaurarSessao();
      expect(auth.isAuthenticated, isFalse);
      expect(storage.read(), isNull);
    });
  });

  test('sessão que expira no meio do uso volta ao login com aviso', () async {
    api.on('POST /auth/login', RespostaFake(200, {
      'token': 'tok',
      'usuario': usuarioJson(id: 3),
    }));
    final auth = criar();
    expect(await auth.login(identifier: 'x', password: 'senha123'), isTrue);
    expect(storage.read(), 'tok');

    storage.avisarTokenRecusado('tok');
    await Future<void>.delayed(Duration.zero);

    expect(auth.isAuthenticated, isFalse);
    expect(auth.consumirAviso(), contains('sessão expirou'));
    expect(auth.consumirAviso(), isNull, reason: 'o aviso aparece uma vez só');
  });

  group('mensagens de erro do login', () {
    test('credencial errada', () async {
      api.on('POST /auth/login', const RespostaFake(401, {
        'error': 'UNAUTHENTICATED',
        'message': 'Usuario ou senha invalidos.',
      }));
      final auth = criar();
      expect(await auth.login(identifier: 'x', password: 'y'), isFalse);
      expect(auth.error, 'Usuário ou senha inválidos');
    });

    test('conta desativada mostra o motivo', () async {
      api.on('POST /auth/login', const RespostaFake(401, {
        'error': 'UNAUTHENTICATED',
        'message': 'Usuario inativo. Contate o administrador.',
      }));
      final auth = criar();
      await auth.login(identifier: 'x', password: 'y');
      expect(auth.error, contains('inativo'));
    });

    test('bloqueio por excesso de tentativas não vira "sem conexão"', () async {
      api.on('POST /auth/login', const RespostaFake(429, {
        'error': 'RATE_LIMIT',
        'message': 'Muitas tentativas de login.',
      }));
      final auth = criar();
      await auth.login(identifier: 'x', password: 'y');
      expect(auth.error, 'Muitas tentativas de login.');
    });
  });

  test('financeiro traz o que o passageiro deve', () async {
    storage.save('tok');
    api.on('GET /usuarios/me/financeiro', const RespostaFake(200, {
      'saldoPago': 0,
      'saldoRecebido': 0,
      'aReceber': [],
      'totalAReceber': 0,
      'totalGeral': 0,
      'aPagar': [
        {
          'idCarona': 9,
          'data': '2026-11-27T12:00:00.000Z',
          'destino': 'Campus',
          'grupoNome': 'Turma',
          'motoristaNome': 'Moto',
          'valor': 14.04,
          'aguardandoConfirmacao': true,
        },
      ],
      'totalAPagar': 14.04,
    }));
    final remote = AuthRemoteDatasource(tokenStorage: storage, dio: api.dio());
    final r = await remote.financeiro();
    expect(r.totalAPagar, 14.04);
    expect(r.aPagar.single.motoristaNome, 'Moto');
    expect(r.aPagar.single.aguardandoConfirmacao, isTrue);
  });
}
