import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:test_tcc/data/datasources/auth_remote_datasource.dart';
import 'package:test_tcc/data/datasources/token_storage.dart';
import 'package:test_tcc/data/repositories/auth_repository_impl.dart';
import 'package:test_tcc/domain/usecases/atualizar_foto_perfil_usecase.dart';
import 'package:test_tcc/domain/usecases/atualizar_perfil_usecase.dart';
import 'package:test_tcc/domain/usecases/login_usecase.dart';
import 'package:test_tcc/domain/usecases/logout_usecase.dart';
import 'package:test_tcc/domain/usecases/register_usecase.dart';
import 'package:test_tcc/domain/usecases/restaurar_sessao_usecase.dart';
import 'package:test_tcc/presentation/app/auth_gate.dart';
import 'package:test_tcc/presentation/controllers/auth_controller.dart';

import '../helpers/fake_api.dart';

void main() {
  testWidgets('sessão expirada mostra o aviso na própria tela de login', (
    tester,
  ) async {
    final api = FakeApi()
      ..on('POST /auth/login', RespostaFake(200, {
        'token': 'tok',
        'usuario': usuarioJson(id: 1),
      }));
    final storage = TokenStorage();
    final repo = AuthRepositoryImpl(
      AuthRemoteDatasource(tokenStorage: storage, dio: api.dio()),
    );
    final auth = AuthController(
      loginUseCase: LoginUseCase(repo),
      registerUseCase: RegisterUseCase(repo),
      logoutUseCase: LogoutUseCase(storage),
      atualizarPerfilUseCase: AtualizarPerfilUseCase(repo),
      atualizarFotoPerfilUseCase: AtualizarFotoPerfilUseCase(repo),
      restaurarSessaoUseCase: RestaurarSessaoUseCase(repo, storage),
      sessaoExpirada: storage.sessaoExpirada,
    );

    await tester.runAsync(() async {
      await auth.login(identifier: 'x', password: 'senha123');
      storage.avisarTokenRecusado('tok');
      await Future<void>.delayed(Duration.zero);
    });
    expect(auth.isAuthenticated, isFalse);

    await tester.pumpWidget(
      ChangeNotifierProvider<AuthController>.value(
        value: auth,
        child: const MaterialApp(home: AuthGate()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Entrar'), findsOneWidget);
    expect(find.textContaining('sessão expirou'), findsOneWidget);
  });
}
