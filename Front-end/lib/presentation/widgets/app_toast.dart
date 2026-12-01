import 'dart:async';

import 'package:flutter/material.dart';
import 'package:test_tcc/core/theme/app_colors.dart';
import 'package:test_tcc/core/theme/app_spacing.dart';

/// Notificação flutuante exibida no TOPO da tela (para nunca tampar a barra
/// inferior, botões de ação ou campo de mensagem). O usuário pode fechar
/// imediatamente tocando no "X" ou arrastando para o lado/cima.
class AppToast {
  AppToast._();

  static OverlayEntry? _atual;
  static Timer? _timer;

  static void fechar() {
    _timer?.cancel();
    _timer = null;
    _atual?.remove();
    _atual = null;
  }

  static void mostrar(
    BuildContext context,
    String mensagem, {
    bool erro = false,
    Duration? duracao,
  }) {
    final overlay = Overlay.maybeOf(context, rootOverlay: true);
    if (overlay == null) return;

    fechar();

    late final OverlayEntry entry;
    entry = OverlayEntry(
      builder: (ctx) => _ToastOverlay(
        mensagem: mensagem,
        erro: erro,
        onClose: () {
          if (_atual == entry) {
            fechar();
          } else {
            entry.remove();
          }
        },
      ),
    );

    _atual = entry;
    overlay.insert(entry);
    _timer = Timer(
      duracao ?? Duration(milliseconds: erro ? 4500 : 3500),
      () {
        if (_atual == entry) fechar();
      },
    );
  }
}

class _ToastOverlay extends StatefulWidget {
  final String mensagem;
  final bool erro;
  final VoidCallback onClose;

  const _ToastOverlay({
    required this.mensagem,
    required this.erro,
    required this.onClose,
  });

  @override
  State<_ToastOverlay> createState() => _ToastOverlayState();
}

class _ToastOverlayState extends State<_ToastOverlay>
    with SingleTickerProviderStateMixin {
  late final AnimationController _anim = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 220),
  )..forward();

  late final Animation<Offset> _slide = Tween<Offset>(
    begin: const Offset(0, -0.35),
    end: Offset.zero,
  ).animate(CurvedAnimation(parent: _anim, curve: Curves.easeOutCubic));

  @override
  void dispose() {
    _anim.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final corDestaque = widget.erro ? AppColors.error : AppColors.primary;
    final icone = widget.erro
        ? Icons.error_outline_rounded
        : Icons.check_circle_outline_rounded;

    return Positioned(
      top: 0,
      left: 0,
      right: 0,
      child: SafeArea(
        bottom: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.sm,
            AppSpacing.lg,
            0,
          ),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520),
              child: SlideTransition(
                position: _slide,
                child: FadeTransition(
                  opacity: _anim,
                  child: Dismissible(
                    key: ValueKey(widget.mensagem),
                    direction: DismissDirection.horizontal,
                    onDismissed: (_) => widget.onClose(),
                    child: Material(
                      color: Colors.transparent,
                      child: Container(
                        decoration: BoxDecoration(
                          color: AppColors.textPrimary,
                          borderRadius: BorderRadius.circular(AppRadius.md),
                          border: Border.all(
                            color: corDestaque.withValues(alpha: 0.45),
                          ),
                          boxShadow: [
                            BoxShadow(
                              color: Colors.black.withValues(alpha: 0.18),
                              blurRadius: 14,
                              offset: const Offset(0, 6),
                            ),
                          ],
                        ),
                        padding: const EdgeInsets.fromLTRB(
                          AppSpacing.md,
                          AppSpacing.sm,
                          AppSpacing.xs,
                          AppSpacing.sm,
                        ),
                        child: Row(
                          children: [
                            Icon(icone, color: corDestaque, size: 22),
                            const SizedBox(width: AppSpacing.md),
                            Expanded(
                              child: Text(
                                widget.mensagem,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 14,
                                  height: 1.3,
                                  fontWeight: FontWeight.w500,
                                ),
                              ),
                            ),
                            IconButton(
                              tooltip: 'Fechar aviso',
                              onPressed: widget.onClose,
                              visualDensity: VisualDensity.compact,
                              icon: const Icon(
                                Icons.close_rounded,
                                color: Colors.white70,
                                size: 20,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
