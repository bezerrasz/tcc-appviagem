import 'dart:async';

import 'package:flutter/foundation.dart';
// Infra de sessão (socket): a lista de grupos é também alimentada em tempo
// real quando o usuário é adicionado a um grupo por outra pessoa.
import 'package:test_tcc/data/datasources/session_socket_service.dart';
import 'package:test_tcc/domain/entities/grupo.dart';
import 'package:test_tcc/domain/failures/grupo_failure.dart';
import 'package:test_tcc/domain/usecases/criar_grupo_usecase.dart';
import 'package:test_tcc/domain/usecases/excluir_grupo_usecase.dart';
import 'package:test_tcc/domain/usecases/listar_grupos_usecase.dart';

/// Dono da lista de grupos do usuário. As telas observam este controller
/// em vez de fazer setState + chamada de usecase espalhados.
class GrupoController extends ChangeNotifier {
  final ListarGruposUseCase _listar;
  final CriarGrupoUseCase _criar;
  final ExcluirGrupoUseCase? _excluir;
  final SessionSocketService _sessionSocket;

  GrupoController({
    required ListarGruposUseCase listar,
    required CriarGrupoUseCase criar,
    ExcluirGrupoUseCase? excluir,
    required SessionSocketService sessionSocket,
  })  : _listar = listar,
        _criar = criar,
        _excluir = excluir,
        _sessionSocket = sessionSocket;

  StreamSubscription<Grupo>? _sessionSub;
  StreamSubscription<int>? _removidoSub;

  List<Grupo> _grupos = const [];
  bool _loading = false;
  bool _excluindo = false;
  String? _error;
  bool _carregouUmaVez = false;

  List<Grupo> get grupos => _grupos;
  bool get loading => _loading;
  bool get excluindo => _excluindo;
  String? get error => _error;
  bool get carregouUmaVez => _carregouUmaVez;

  Future<void> carregar() async {
    _loading = true;
    _error = null;
    notifyListeners();
    try {
      _grupos = await _listar();
    } on GrupoFailure catch (f) {
      _error = f.message;
    } finally {
      _loading = false;
      _carregouUmaVez = true;
      notifyListeners();
    }
  }

  /// Cria o grupo e o coloca no topo da lista.
  /// Repassa [GrupoFailure] para a tela exibir o erro no formulário.
  Future<Grupo> criar({required String nome}) async {
    final grupo = await _criar(nome: nome);
    _grupos = [grupo, ..._grupos];
    notifyListeners();
    return grupo;
  }

  /// Exclui (desativa) um grupo onde o usuário é administrador.
  Future<bool> excluir(int idGrupo) async {
    final usecase = _excluir;
    if (usecase == null || _excluindo) return false;
    _excluindo = true;
    _error = null;
    notifyListeners();
    try {
      await usecase(idGrupo);
      _grupos = _grupos.where((g) => g.idGrupo != idGrupo).toList();
      return true;
    } on GrupoFailure catch (f) {
      _error = f.message;
      return false;
    } catch (_) {
      _error = 'Não foi possível excluir o grupo.';
      return false;
    } finally {
      _excluindo = false;
      notifyListeners();
    }
  }

  /// Liga o realtime de sessão: passa a receber, ao vivo, grupos em que o
  /// usuário foi adicionado ou dos quais foi removido.
  void iniciarSessaoRealtime() {
    _sessionSub?.cancel();
    _removidoSub?.cancel();
    _sessionSub = _sessionSocket.conectar().listen(
      _aoSerAdicionado,
      onError: (_) {},
    );
    _removidoSub = _sessionSocket.grupoRemovido.listen(
      _aoPerderGrupo,
      onError: (_) {},
    );
  }

  void encerrarSessaoRealtime() {
    _sessionSub?.cancel();
    _sessionSub = null;
    _removidoSub?.cancel();
    _removidoSub = null;
    _sessionSocket.desconectar();
  }

  /// Esquece os grupos do usuário anterior (logout). Sem isto, ao entrar com
  /// outra conta os grupos antigos apareciam até o novo GET terminar. Não
  /// notifica por padrão para poder ser chamado no `dispose()` do `HomeShell`.
  void limpar({bool notificar = false}) {
    _grupos = const [];
    _error = null;
    _loading = false;
    _excluindo = false;
    _carregouUmaVez = false;
    if (notificar) notifyListeners();
  }

  void _aoSerAdicionado(Grupo grupo) {
    if (_grupos.any((g) => g.idGrupo == grupo.idGrupo)) return; // dedupe
    _grupos = [grupo, ..._grupos];
    notifyListeners();
  }

  void _aoPerderGrupo(int idGrupo) {
    final antes = _grupos.length;
    _grupos = _grupos.where((g) => g.idGrupo != idGrupo).toList();
    if (_grupos.length != antes) notifyListeners();
  }

  @override
  void dispose() {
    _sessionSub?.cancel();
    _removidoSub?.cancel();
    _sessionSocket.desconectar();
    super.dispose();
  }
}
