import 'package:dio/dio.dart';
import 'package:test_tcc/data/datasources/token_storage.dart';

/// Interceptor comum a todos os datasources: põe o token no header e, quando o
/// servidor responde 401 a uma requisição autenticada, avisa o [TokenStorage]
/// que a sessão acabou.
///
/// Antes cada datasource repetia só a parte do header; um token vencido (24h)
/// deixava o usuário "logado", com toda ação falhando como "sem conexão".
class AuthInterceptor extends Interceptor {
  final TokenStorage _tokenStorage;

  static const _chaveToken = 'tokenEnviado';

  AuthInterceptor(this._tokenStorage);

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final token = _tokenStorage.read();
    if (token != null && token.isNotEmpty) {
      options.headers['Authorization'] = 'Bearer $token';
      options.extra[_chaveToken] = token;
    }
    handler.next(options);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) {
    final tokenEnviado = err.requestOptions.extra[_chaveToken];
    if (err.response?.statusCode == 401 && tokenEnviado is String) {
      _tokenStorage.avisarTokenRecusado(tokenEnviado);
    }
    handler.next(err);
  }
}

/// Mensagem exibida quando a sessão expira no meio do uso.
const String mensagemSessaoExpirada = 'Sua sessão expirou. Entre novamente.';
