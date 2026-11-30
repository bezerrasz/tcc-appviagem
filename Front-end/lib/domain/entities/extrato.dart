/// Tipo de um movimento do extrato.
enum TipoMovimento {
  /// Pix pago como passageiro (confirmado pelo motorista).
  pagamento,

  /// Parte do motorista no rateio, contada ao concluir a carona (sem Pix).
  parteMotorista,

  /// Pix recebido de um passageiro (confirmado pelo motorista).
  recebimento,
}

extension TipoMovimentoInfo on TipoMovimento {
  /// Gasto (pagamento ou parte do motorista) ou ganho (recebimento).
  bool get ehGasto => this != TipoMovimento.recebimento;

  String get label => switch (this) {
        TipoMovimento.pagamento => 'Pix pago',
        TipoMovimento.parteMotorista => 'Sua parte como motorista',
        TipoMovimento.recebimento => 'Pix recebido',
      };
}

TipoMovimento? tipoMovimentoFromString(Object? raw) => switch (raw) {
      'pagamento' => TipoMovimento.pagamento,
      'parte_motorista' => TipoMovimento.parteMotorista,
      'recebimento' => TipoMovimento.recebimento,
      _ => null,
    };

/// Um valor gasto ou ganho numa carona.
class MovimentoExtrato {
  final TipoMovimento tipo;
  final DateTime data;
  final double valor;
  final int idCarona;
  final String? destino;
  final String? grupoNome;

  /// Quem está do outro lado: o motorista (no Pix pago) ou o passageiro (no
  /// Pix recebido). Null na parte do motorista.
  final String? pessoa;

  const MovimentoExtrato({
    required this.tipo,
    required this.data,
    required this.valor,
    required this.idCarona,
    this.destino,
    this.grupoNome,
    this.pessoa,
  });
}

/// Quanto o usuário gastou e ganhou num período, com os movimentos.
class Extrato {
  final DateTime de;
  final DateTime ate;
  final double totalGasto;
  final double totalGanho;
  final List<MovimentoExtrato> movimentos;

  const Extrato({
    required this.de,
    required this.ate,
    required this.totalGasto,
    required this.totalGanho,
    required this.movimentos,
  });
}
