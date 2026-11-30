import 'package:test_tcc/domain/entities/extrato.dart';
import 'package:test_tcc/domain/entities/resumo_financeiro.dart';
import 'package:test_tcc/domain/entities/user.dart';

abstract class AuthRepository {
  Future<User> login({required String identifier, required String password});

  /// Usuário da sessão salva (token já guardado).
  Future<User> me();

  Future<User> register({
    required String name,
    required String email,
    required String password,
    required String cpf,
    required DateTime dataNascimento,
    required TipoUsuario tipo,
  });

  Future<User> atualizarPerfil({
    String? email,
    DateTime? dataNascimento,
    String? chavePix,
  });

  Future<ResumoFinanceiro> financeiro();

  /// Quanto gastou e ganhou no período [de, ate).
  Future<Extrato> extrato({required DateTime de, required DateTime ate});

  Future<User> atualizarFoto({
    required List<int> bytes,
    required String nomeArquivo,
    required String mimeType,
  });
}
