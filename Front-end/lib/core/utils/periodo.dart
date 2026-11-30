/// Períodos fixos do extrato. O personalizado vem de um intervalo escolhido.
enum PeriodoExtrato { semana, mes, ano, personalizado }

extension PeriodoExtratoLabel on PeriodoExtrato {
  String get label => switch (this) {
        PeriodoExtrato.semana => 'Semana',
        PeriodoExtrato.mes => 'Mês',
        PeriodoExtrato.ano => 'Ano',
        PeriodoExtrato.personalizado => 'Período',
      };
}

/// Intervalo [de, ate) no fuso do aparelho. A semana vai de segunda a
/// domingo; mês e ano são os do calendário. [ate] é exclusivo (meia-noite do
/// dia seguinte ao último dia), igual ao que a API espera.
({DateTime de, DateTime ate}) intervaloDoPeriodo(
  PeriodoExtrato periodo,
  DateTime agora,
) {
  final hoje = DateTime(agora.year, agora.month, agora.day);
  return switch (periodo) {
    PeriodoExtrato.semana => (
        // Construtor em vez de subtract(Duration): não erra em troca de
        // horário de verão (dia com 23 ou 25 horas).
        de: DateTime(
          hoje.year,
          hoje.month,
          hoje.day - (hoje.weekday - DateTime.monday),
        ),
        ate: DateTime(
          hoje.year,
          hoje.month,
          hoje.day - (hoje.weekday - DateTime.monday) + 7,
        ),
      ),
    PeriodoExtrato.mes => (
        de: DateTime(hoje.year, hoje.month),
        ate: DateTime(hoje.year, hoje.month + 1),
      ),
    PeriodoExtrato.ano => (
        de: DateTime(hoje.year),
        ate: DateTime(hoje.year + 1),
      ),
    // Sem intervalo escolhido ainda: usa o mês atual.
    PeriodoExtrato.personalizado => intervaloDoPeriodo(PeriodoExtrato.mes, agora),
  };
}

/// Intervalo de um dia [inicio] até o dia [fim] (inclusive), no fuso do
/// aparelho, no mesmo formato [de, ate) dos períodos fixos.
({DateTime de, DateTime ate}) intervaloDeDias(DateTime inicio, DateTime fim) => (
      de: DateTime(inicio.year, inicio.month, inicio.day),
      ate: DateTime(fim.year, fim.month, fim.day + 1),
    );
