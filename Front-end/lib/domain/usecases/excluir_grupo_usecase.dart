import 'package:test_tcc/domain/repositories/grupo_repository.dart';

class ExcluirGrupoUseCase {
  final GrupoRepository repository;

  const ExcluirGrupoUseCase(this.repository);

  Future<void> call(int idGrupo) => repository.excluir(idGrupo);
}
