import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:test_tcc/core/theme/app_theme.dart';
import 'package:test_tcc/presentation/app/auth_gate.dart';

class App extends StatelessWidget {
  const App({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Share a Ride',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      // Calendários (data de nascimento, período do extrato) e textos padrão
      // do Material em português; antes apareciam em inglês.
      locale: const Locale('pt', 'BR'),
      supportedLocales: const [Locale('pt', 'BR')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      home: const AuthGate(),
    );
  }
}
