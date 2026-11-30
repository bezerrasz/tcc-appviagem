import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:test_tcc/data/datasources/auth_remote_datasource.dart';
import 'package:test_tcc/data/datasources/grupo_remote_datasource.dart';
import 'package:test_tcc/data/datasources/session_socket_service.dart';
import 'package:test_tcc/data/datasources/token_storage.dart';
import 'package:test_tcc/data/repositories/auth_repository_impl.dart';
import 'package:test_tcc/data/repositories/grupo_repository_impl.dart';
import 'package:test_tcc/domain/usecases/atualizar_foto_perfil_usecase.dart';
import 'package:test_tcc/domain/usecases/atualizar_perfil_usecase.dart';
import 'package:test_tcc/domain/usecases/criar_grupo_usecase.dart';
import 'package:test_tcc/domain/usecases/listar_grupos_usecase.dart';
import 'package:test_tcc/domain/usecases/login_usecase.dart';
import 'package:test_tcc/domain/usecases/logout_usecase.dart';
import 'package:test_tcc/domain/usecases/register_usecase.dart';
import 'package:test_tcc/presentation/controllers/auth_controller.dart';
import 'package:test_tcc/presentation/controllers/financeiro_controller.dart';
import 'package:test_tcc/presentation/controllers/grupo_controller.dart';
import 'package:test_tcc/presentation/pages/home/tabs/inicio_tab.dart';
import 'package:test_tcc/presentation/widgets/user_avatar.dart';

import '../helpers/fake_api.dart';

// PNG 1x1 (o caso de uso confere a assinatura antes de enviar).
const _png = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, //
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
];

void main() {
  testWidgets('a tela Início mostra a foto e troca quando o avatar muda', (
    tester,
  ) async {
    final api = FakeApi()
      ..on('POST /auth/login', RespostaFake(200, {
        'token': 'tok',
        'usuario': usuarioJson(id: 1),
      }))
      ..on('PUT /usuarios/me/foto', RespostaFake(200, {
        ...usuarioJson(id: 1),
        'fotoPerfil': '1-111.png',
      }));
    final storage = TokenStorage();
    final authRepo = AuthRepositoryImpl(
      AuthRemoteDatasource(tokenStorage: storage, dio: api.dio()),
    );
    final grupoRepo = GrupoRepositoryImpl(
      GrupoRemoteDatasource(tokenStorage: storage, dio: api.dio()),
    );
    final socket = SessionSocketService(tokenStorage: storage);
    final auth = AuthController(
      loginUseCase: LoginUseCase(authRepo),
      registerUseCase: RegisterUseCase(authRepo),
      logoutUseCase: LogoutUseCase(storage),
      atualizarPerfilUseCase: AtualizarPerfilUseCase(authRepo),
      atualizarFotoPerfilUseCase: AtualizarFotoPerfilUseCase(authRepo),
    );
    await tester.runAsync(
      () => auth.login(identifier: 'x', password: 'senha123'),
    );

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<TokenStorage>.value(value: storage),
          ChangeNotifierProvider<AuthController>.value(value: auth),
          ChangeNotifierProvider(
            create: (_) => GrupoController(
              listar: ListarGruposUseCase(grupoRepo),
              criar: CriarGrupoUseCase(grupoRepo),
              sessionSocket: socket,
            ),
          ),
          ChangeNotifierProvider(
            create: (_) =>
                FinanceiroController(repo: authRepo, sessionSocket: socket),
          ),
        ],
        child: MaterialApp(home: Scaffold(body: InicioTab(onVerGrupos: () {}))),
      ),
    );

    UserAvatar avatar() => tester.widget<UserAvatar>(find.byType(UserAvatar));
    expect(avatar().fotoPerfil, isNull);

    await tester.runAsync(() => auth.atualizarFoto(_png));
    await tester.pump();

    expect(avatar().fotoPerfil, '1-111.png');
  });

  testWidgets('conta só de motorista também vê o total pago (a parte dele)', (
    tester,
  ) async {
    final api = FakeApi()
      ..on('POST /auth/login', RespostaFake(200, {
        'token': 'tok',
        'usuario': {...usuarioJson(id: 2, tipo: 'motorista'), 'saldoPago': 6.83},
      }));
    final storage = TokenStorage();
    final authRepo = AuthRepositoryImpl(
      AuthRemoteDatasource(tokenStorage: storage, dio: api.dio()),
    );
    final grupoRepo = GrupoRepositoryImpl(
      GrupoRemoteDatasource(tokenStorage: storage, dio: api.dio()),
    );
    final socket = SessionSocketService(tokenStorage: storage);
    final auth = AuthController(
      loginUseCase: LoginUseCase(authRepo),
      registerUseCase: RegisterUseCase(authRepo),
      logoutUseCase: LogoutUseCase(storage),
      atualizarPerfilUseCase: AtualizarPerfilUseCase(authRepo),
      atualizarFotoPerfilUseCase: AtualizarFotoPerfilUseCase(authRepo),
    );
    await tester.runAsync(
      () => auth.login(identifier: 'x', password: 'senha123'),
    );

    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<TokenStorage>.value(value: storage),
          ChangeNotifierProvider<AuthController>.value(value: auth),
          ChangeNotifierProvider(
            create: (_) => GrupoController(
              listar: ListarGruposUseCase(grupoRepo),
              criar: CriarGrupoUseCase(grupoRepo),
              sessionSocket: socket,
            ),
          ),
          ChangeNotifierProvider(
            create: (_) =>
                FinanceiroController(repo: authRepo, sessionSocket: socket),
          ),
        ],
        child: MaterialApp(home: Scaffold(body: InicioTab(onVerGrupos: () {}))),
      ),
    );

    expect(find.text('Total pago em caronas'), findsOneWidget);
    expect(find.text('R\$ 6,83'), findsOneWidget);
    expect(find.text('Total recebido em caronas'), findsOneWidget);
  });
}
