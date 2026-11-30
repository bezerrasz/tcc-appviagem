import 'package:test_tcc/data/datasources/token_storage.dart';
import 'package:test_tcc/domain/entities/user.dart';
import 'package:test_tcc/domain/failures/auth_failure.dart';
import 'package:test_tcc/domain/repositories/auth_repository.dart';

/// Ao abrir o app, recupera o usuário do token salvo na sessão anterior.
/// Null quando não há sessão salva ou ela não vale mais (o servidor recusou o
/// token, ou está fora do ar: nesse caso o token fica salvo para a próxima).
class RestaurarSessaoUseCase {
  final AuthRepository repository;
  final TokenStorage tokenStorage;

  const RestaurarSessaoUseCase(this.repository, this.tokenStorage);

  bool get temSessaoSalva => (tokenStorage.read() ?? '').isNotEmpty;

  Future<User?> call() async {
    if (!temSessaoSalva) return null;
    try {
      return await repository.me();
    } on AuthFailure {
      return null;
    }
  }
}
