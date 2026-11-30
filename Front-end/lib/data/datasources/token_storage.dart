import 'dart:async';

import 'package:shared_preferences/shared_preferences.dart';

/// Guarda o token JWT da sessão.
///
/// Antes ficava só em memória: recarregar a página (web) ou reabrir o app
/// deslogava o usuário. Agora o token também é salvo no armazenamento local
/// (localStorage no navegador, SharedPreferences no celular) e lido por
/// [carregar] na abertura do app. Sem [carregar] (ex.: testes) funciona só em
/// memória, como antes.
class TokenStorage {
  static const _chave = 'auth_token';

  String? _token;
  SharedPreferences? _prefs;
  final StreamController<void> _sessaoExpirada =
      StreamController<void>.broadcast();

  /// Emite quando o servidor recusa o token atual (expirado, inválido ou de
  /// usuário desativado). O [AuthController] escuta e volta para o login.
  Stream<void> get sessaoExpirada => _sessaoExpirada.stream;

  /// Lê o token salvo na última sessão. Falha ao acessar o armazenamento não
  /// impede o app de abrir: só não restaura a sessão.
  Future<void> carregar() async {
    try {
      _prefs = await SharedPreferences.getInstance();
      _token = _prefs!.getString(_chave);
    } catch (_) {
      _prefs = null;
    }
  }

  String? read() => _token;

  void save(String token) {
    _token = token;
    _prefs?.setString(_chave, token);
  }

  void clear() {
    _token = null;
    _prefs?.remove(_chave);
  }

  /// Chamado quando uma requisição feita com [tokenUsado] volta 401. Só derruba
  /// a sessão se esse ainda for o token atual (uma resposta atrasada de antes
  /// de um novo login não desloga ninguém).
  void avisarTokenRecusado(String tokenUsado) {
    if (_token == null || _token != tokenUsado) return;
    clear();
    _sessaoExpirada.add(null);
  }
}
