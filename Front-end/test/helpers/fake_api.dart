import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

/// Resposta simulada da API: status + corpo JSON.
class RespostaFake {
  final int status;
  final Object? corpo;
  const RespostaFake(this.status, [this.corpo]);
}

/// Adapter do Dio que não acessa a rede: responde conforme [rotas]
/// ("METODO /caminho" -> resposta) e registra as requisições recebidas.
class FakeApi implements HttpClientAdapter {
  final Map<String, RespostaFake Function(RequestOptions)> rotas = {};
  final List<RequestOptions> recebidas = [];

  void on(String metodoECaminho, RespostaFake resposta) {
    rotas[metodoECaminho] = (_) => resposta;
  }

  Dio dio() => Dio(BaseOptions(baseUrl: 'http://api.teste'))
    ..httpClientAdapter = this;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    recebidas.add(options);
    final chave = '${options.method} ${options.path}';
    final rota = rotas[chave];
    if (rota == null) {
      return ResponseBody.fromString(
        jsonEncode({'error': 'NOT_FOUND', 'message': 'sem rota fake: $chave'}),
        404,
        headers: _json,
      );
    }
    final r = rota(options);
    return ResponseBody.fromString(jsonEncode(r.corpo), r.status, headers: _json);
  }

  static const _json = {
    Headers.contentTypeHeader: [Headers.jsonContentType],
  };

  @override
  void close({bool force = false}) {}
}

/// JSON de usuário no formato da API.
Map<String, dynamic> usuarioJson({
  int id = 1,
  String tipo = 'ambos',
  String nome = 'Fulano',
}) => {
  'idUsuario': id,
  'nome': nome,
  'email': '$nome@t.com'.toLowerCase(),
  'tipo': tipo,
  'dataNascimento': '1995-03-10',
  'saldoPago': 0,
  'saldoRecebido': 0,
  'chavePix': null,
  'fotoPerfil': null,
};

/// JSON de detalhe de carona no formato da API.
Map<String, dynamic> caronaDetalheJson({
  int idMotorista = 10,
  String status = 'aberta',
  List<Map<String, dynamic>> passageiros = const [],
}) => {
  'idCarona': 5,
  'idGrupo': 2,
  'grupoNome': 'Turma',
  'status': status,
  'data': '2026-11-27T12:00:00.000Z',
  'destino': 'Campus',
  'lugares': 4,
  'ocupadas': 0,
  'motorista': {'idUsuario': idMotorista, 'nome': 'Moto', 'chavePix': null},
  'carro': null,
  'passageiros': passageiros,
  'custos': null,
};
