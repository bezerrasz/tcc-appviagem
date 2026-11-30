import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:test_tcc/core/theme/app_colors.dart';
import 'package:test_tcc/core/theme/app_spacing.dart';
import 'package:test_tcc/core/theme/app_typography.dart';
import 'package:test_tcc/core/utils/formatters.dart';
import 'package:test_tcc/core/utils/periodo.dart';
import 'package:test_tcc/domain/entities/extrato.dart';
import 'package:test_tcc/presentation/controllers/extrato_controller.dart';
import 'package:test_tcc/presentation/widgets/app_card.dart';
import 'package:test_tcc/presentation/widgets/state_views.dart';

/// Extrato por período: quanto o usuário gastou (Pix pagos e, se motorista, a
/// própria parte das caronas) e quanto ganhou (Pix recebidos, se motorista).
/// Períodos fixos (semana, mês, ano) ou de uma data a outra.
class ExtratoPage extends StatelessWidget {
  /// Motorista/ambos: também tem ganhos (e o filtro gastos/ganhos).
  final bool recebeCaronas;

  const ExtratoPage({super.key, required this.recebeCaronas});

  Future<void> _escolherIntervalo(
    BuildContext context,
    ExtratoController c,
  ) async {
    final hoje = DateTime.now();
    final escolhido = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2020),
      lastDate: DateTime(hoje.year + 1, 12, 31),
      initialDateRange: DateTimeRange(start: c.inicio, end: c.fim),
      helpText: 'Escolha o período',
      saveText: 'Aplicar',
    );
    if (escolhido == null) return;
    await c.escolherIntervalo(escolhido.start, escolhido.end);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.watch<ExtratoController>();
    final e = c.extrato;

    return Scaffold(
      appBar: AppBar(title: const Text('Extrato')),
      body: RefreshIndicator(
        color: AppColors.primary,
        onRefresh: c.carregar,
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.xl),
          children: [
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.sm,
              children: [
                for (final p in PeriodoExtrato.values)
                  ChoiceChip(
                    label: Text(p.label),
                    avatar: p == PeriodoExtrato.personalizado
                        ? const Icon(Icons.date_range, size: 16)
                        : null,
                    selected: c.periodo == p,
                    onSelected: (_) => p == PeriodoExtrato.personalizado
                        ? _escolherIntervalo(context, c)
                        : c.escolherPeriodo(p),
                  ),
              ],
            ),
            const SizedBox(height: AppSpacing.sm),
            Text(
              '${formatData(c.inicio)} a ${formatData(c.fim)}',
              style: AppTypography.caption,
            ),
            const SizedBox(height: AppSpacing.lg),
            Row(
              children: [
                Expanded(
                  child: _CardTotal(
                    titulo: 'Saída',
                    valor: e?.totalGasto,
                    icone: Icons.north_east,
                    cor: AppColors.error,
                  ),
                ),
                if (recebeCaronas) ...[
                  const SizedBox(width: AppSpacing.md),
                  Expanded(
                    child: _CardTotal(
                      titulo: 'Entrada',
                      valor: e?.totalGanho,
                      icone: Icons.south_west,
                      cor: AppColors.success,
                    ),
                  ),
                ],
              ],
            ),
            if (recebeCaronas && e != null) ...[
              const SizedBox(height: AppSpacing.sm),
              Text(
                'Saldo do período: ${formatMoeda(e.totalGanho - e.totalGasto)}',
                style: AppTypography.caption,
              ),
            ],
            const SizedBox(height: AppSpacing.xl),
            Row(
              children: [
                Expanded(
                  child: Text('Movimentos', style: AppTypography.title),
                ),
                if (recebeCaronas)
                  SegmentedButton<FiltroMovimento>(
                    showSelectedIcon: false,
                    style: const ButtonStyle(
                      visualDensity: VisualDensity.compact,
                    ),
                    segments: const [
                      ButtonSegment(
                        value: FiltroMovimento.todos,
                        label: Text('Todos'),
                      ),
                      ButtonSegment(
                        value: FiltroMovimento.gastos,
                        label: Text('Gastos'),
                      ),
                      ButtonSegment(
                        value: FiltroMovimento.ganhos,
                        label: Text('Ganhos'),
                      ),
                    ],
                    selected: {c.filtro},
                    onSelectionChanged: (s) => c.escolherFiltro(s.first),
                  ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            if (c.loading && e == null)
              const LoadingView()
            else if (c.error != null && e == null)
              ErrorView(message: c.error!, onRetry: c.carregar)
            else if (c.movimentos.isEmpty)
              const EmptyState(
                icon: Icons.receipt_long_outlined,
                title: 'Nenhum movimento',
                message: 'Não há valores pagos ou recebidos neste período.',
              )
            else
              AppCard(
                padding: EdgeInsets.zero,
                child: Column(
                  children: [
                    for (var i = 0; i < c.movimentos.length; i++) ...[
                      if (i > 0) const Divider(height: 1),
                      _LinhaMovimento(movimento: c.movimentos[i]),
                    ],
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
}

class _CardTotal extends StatelessWidget {
  final String titulo;
  final double? valor;
  final IconData icone;
  final Color cor;

  const _CardTotal({
    required this.titulo,
    required this.valor,
    required this.icone,
    required this.cor,
  });

  @override
  Widget build(BuildContext context) {
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icone, color: cor, size: 18),
              const SizedBox(width: AppSpacing.xs),
              Text(titulo, style: AppTypography.caption),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            valor == null ? '—' : formatMoeda(valor!),
            style: AppTypography.headline.copyWith(color: cor),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }
}

class _LinhaMovimento extends StatelessWidget {
  final MovimentoExtrato movimento;

  const _LinhaMovimento({required this.movimento});

  @override
  Widget build(BuildContext context) {
    final m = movimento;
    final gasto = m.tipo.ehGasto;
    final detalhe = [
      formatData(m.data),
      if (m.destino != null && m.destino!.isNotEmpty) m.destino!,
      if (m.pessoa != null) gasto ? 'para ${m.pessoa}' : 'de ${m.pessoa}',
    ].join(' • ');

    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.lg,
        vertical: AppSpacing.md,
      ),
      child: Row(
        children: [
          Icon(
            gasto ? Icons.north_east : Icons.south_west,
            color: gasto ? AppColors.error : AppColors.success,
            size: 20,
          ),
          const SizedBox(width: AppSpacing.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(m.tipo.label, style: AppTypography.label),
                const SizedBox(height: 2),
                Text(
                  detalhe,
                  style: AppTypography.caption,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          Text(
            '${gasto ? '-' : '+'} ${formatMoeda(m.valor)}',
            style: AppTypography.label.copyWith(
              color: gasto ? AppColors.error : AppColors.success,
            ),
          ),
        ],
      ),
    );
  }
}
