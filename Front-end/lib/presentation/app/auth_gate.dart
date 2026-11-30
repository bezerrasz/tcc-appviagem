import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:test_tcc/presentation/controllers/auth_controller.dart';
import 'package:test_tcc/presentation/pages/admin/admin_page.dart';
import 'package:test_tcc/presentation/pages/auth/login_page.dart';
import 'package:test_tcc/presentation/pages/home/home_shell.dart';

/// Decide a tela raiz a partir do estado de autenticação.
/// Login/logout passam a ser reativos — sem Navigator manual.
///
/// Na abertura tenta restaurar a sessão salva; enquanto confere, mostra um
/// carregamento em vez de piscar a tela de login.
class AuthGate extends StatefulWidget {
  const AuthGate({super.key});

  @override
  State<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<AuthGate> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) context.read<AuthController>().restaurarSessao();
    });
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthController>();
    if (auth.restaurando) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }
    if (!auth.isAuthenticated) return const LoginPage();
    if (auth.isAdmin) return const AdminPage();
    return const HomeShell();
  }
}
