'use strict';

// Data de conclusao da carona. O extrato por periodo (semana, mes, ano ou de
// uma data a outra) precisa saber QUANDO cada valor foi gasto ou recebido:
//   - Pix de passageiro: carona_usuario.dataPagamento (ja existia);
//   - parte do motorista: data de conclusao da carona (esta coluna).
//
// Caronas ja concluidas nao guardavam essa data: recebem a data da propria
// carona (o anuncio) como aproximacao. Idempotente.
module.exports = {
  async up(queryInterface, Sequelize) {
    const colunas = await queryInterface.describeTable('carona');
    if (!colunas.dataConclusao) {
      await queryInterface.addColumn('carona', 'dataConclusao', {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }
    await queryInterface.sequelize.query(
      "UPDATE carona SET dataConclusao = data WHERE status = 'concluida' AND dataConclusao IS NULL",
    );
  },

  async down(queryInterface) {
    const colunas = await queryInterface.describeTable('carona');
    if (colunas.dataConclusao) {
      await queryInterface.removeColumn('carona', 'dataConclusao');
    }
  },
};
