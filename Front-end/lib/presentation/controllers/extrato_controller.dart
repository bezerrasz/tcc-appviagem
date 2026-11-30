import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:test_tcc/core/utils/periodo.dart';
import 'package:test_tcc/domain/entities/extrato.dart';
import 'package:test_tcc/domain/failures/auth_failure.dart';
import 'package:test_tcc/domain/repositories/auth_repository.dart';

/// Filtro da lista de movimentos, para quem tem gastos e ganhos.
enum FiltroMovimento { todos, gastos, ganhos }

/// Estado da tela de extrato: período (semana, mês, ano ou de uma data a
/// outra), filtro de gastos/ganhos e o extrato carregado da API.
class ExtratoController extends ChangeNotifier {
  final AuthRepository _repo;
  final DateTime Function() _agora;
  StreamSubscription<void>? _avisos;

  ExtratoController({
    required AuthRepository repo,
    DateTime Function()? agora,
    Stream<void>? financeiroAtualizado,
  })  : _repo = repo,
        _agora = agora ?? DateTime.now {
    _intervalo = intervaloDoPeriodo(_periodo, _agora());
    // Pix confirmado ou carona concluída: recarrega o período exibido.
    _avisos = financeiroAtualizado?.listen((_) => carregar());
  }

  PeriodoExtrato _periodo = PeriodoExtrato.mes;
  late ({DateTime de, DateTime ate}) _intervalo;
  FiltroMovimento _filtro = FiltroMovimento.todos;
  Extrato? _extrato;
  bool _loading = false;
  String? _error;
  int _geracao = 0;
  bool _disposed = false;

  PeriodoExtrato get periodo => _periodo;
  FiltroMovimento get filtro => _filtro;
  Extrato? get extrato => _extrato;
  bool get loading => _loading;
  String? get error => _error;

  /// Primeiro dia do período.
  DateTime get inicio => _intervalo.de;

  /// Último dia do período (o [ate] da API é exclusivo).
  DateTime get fim => _intervalo.ate.subtract(const Duration(days: 1));

  /// Movimentos do extrato conforme o filtro escolhido.
  List<MovimentoExtrato> get movimentos {
    final todos = _extrato?.movimentos ?? const <MovimentoExtrato>[];
    return switch (_filtro) {
      FiltroMovimento.todos => todos,
      FiltroMovimento.gastos => todos.where((m) => m.tipo.ehGasto).toList(),
      FiltroMovimento.ganhos => todos.where((m) => !m.tipo.ehGasto).toList(),
    };
  }

  /// Semana, mês ou ano atual.
  Future<void> escolherPeriodo(PeriodoExtrato periodo) {
    _periodo = periodo;
    _intervalo = intervaloDoPeriodo(periodo, _agora());
    return carregar();
  }

  /// De um dia a outro (inclusive). Datas invertidas são reordenadas.
  Future<void> escolherIntervalo(DateTime inicio, DateTime fim) {
    final (a, b) = inicio.isAfter(fim) ? (fim, inicio) : (inicio, fim);
    _periodo = PeriodoExtrato.personalizado;
    _intervalo = intervaloDeDias(a, b);
    return carregar();
  }

  void escolherFiltro(FiltroMovimento filtro) {
    if (_filtro == filtro) return;
    _filtro = filtro;
    notifyListeners();
  }

  Future<void> carregar() async {
    final geracao = ++_geracao;
    _loading = true;
    _error = null;
    notifyListeners();
    try {
      final novo = await _repo.extrato(de: _intervalo.de, ate: _intervalo.ate);
      if (_disposed || geracao != _geracao) return;
      _extrato = novo;
    } on AuthFailure catch (f) {
      if (_disposed || geracao != _geracao) return;
      _error = f.message;
    } catch (_) {
      if (_disposed || geracao != _geracao) return;
      _error = 'Não foi possível carregar o extrato.';
    }
    _loading = false;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _avisos?.cancel();
    super.dispose();
  }
}
