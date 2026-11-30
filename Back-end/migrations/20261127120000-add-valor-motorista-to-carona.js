'use strict';

// O rateio divide o total igualmente entre todos os ocupantes, motorista
// incluso. Ate aqui so os passageiros tinham a parte registrada (valorDevido);
// a do motorista nao aparecia em lugar nenhum. Agora:
//   - carona.valorMotorista: parte do motorista, fixada na conclusao;
//   - essa parte soma no usuario.saldoPago do motorista (ele nao faz Pix,
//     ja pagou abastecendo; o saldo so mostra o que ele gastou).
//
// Caronas ja concluidas recebem o mesmo tratamento: a parte do motorista e
// o valorDevido fixado para os passageiros dela, e entra no saldoPago dele.
// Idempotente: so adiciona a coluna se faltar e so preenche o que esta nulo.

async function temColuna(queryInterface) {
  const colunas = await queryInterface.describeTable('carona');
  return Boolean(colunas.valorMotorista);
}

module.exports = {
  async up(queryInterface, Sequelize) {
    if (!(await temColuna(queryInterface))) {
      await queryInterface.addColumn('carona', 'valorMotorista', {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: true,
      });
    }

    await queryInterface.sequelize.transaction(async (transaction) => {
      // So caronas concluidas ainda sem a parte do motorista: cada uma e
      // preenchida e somada no saldo uma unica vez (rodar de novo nao acha
      // nada nulo e nao soma duas vezes).
      const [caronas] = await queryInterface.sequelize.query(
        `SELECT c.idCarona, c.idMotorista, MAX(cu.valorDevido) AS valor
           FROM carona c
           JOIN carona_usuario cu
             ON cu.idCarona = c.idCarona
            AND cu.status = 'aprovado'
            AND cu.valorDevido > 0
          WHERE c.status = 'concluida'
            AND c.ativo = 1
            AND c.valorMotorista IS NULL
          GROUP BY c.idCarona, c.idMotorista`,
        { transaction },
      );

      for (const { idCarona, idMotorista, valor } of caronas) {
        await queryInterface.sequelize.query(
          'UPDATE carona SET valorMotorista = :valor WHERE idCarona = :idCarona',
          { replacements: { valor, idCarona }, transaction },
        );
        if (idMotorista) {
          await queryInterface.sequelize.query(
            'UPDATE usuario SET saldoPago = saldoPago + :valor WHERE idUsuario = :idMotorista',
            { replacements: { valor, idMotorista }, transaction },
          );
        }
      }
    });
  },

  async down(queryInterface) {
    if (!(await temColuna(queryInterface))) return;
    await queryInterface.sequelize.transaction(async (transaction) => {
      // Desfaz o que a parte do motorista somou nos saldos.
      await queryInterface.sequelize.query(
        `UPDATE usuario u
           JOIN (SELECT idMotorista, SUM(valorMotorista) AS total
                   FROM carona
                  WHERE valorMotorista IS NOT NULL
                  GROUP BY idMotorista) x
             ON x.idMotorista = u.idUsuario
            SET u.saldoPago = GREATEST(u.saldoPago - x.total, 0)`,
        { transaction },
      );
    });
    await queryInterface.removeColumn('carona', 'valorMotorista');
  },
};
