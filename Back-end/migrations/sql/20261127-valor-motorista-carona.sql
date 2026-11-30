-- ============================================================================
-- Parte do motorista no rateio da carona
-- (equivalente SQL da migration 20261127120000-add-valor-motorista-to-carona).
-- MySQL. Aplicar nesta ordem, uma unica vez.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- carona.valorMotorista
-- O total da viagem e dividido igualmente entre todos, motorista incluso. A
-- parte dele e fixada na conclusao; ele nao faz Pix (ja pagou abastecendo),
-- mas o valor soma no saldoPago dele para mostrar o que gastou.
-- ----------------------------------------------------------------------------
ALTER TABLE `carona`
  ADD COLUMN `valorMotorista` DECIMAL(10, 2) NULL;

-- ----------------------------------------------------------------------------
-- Caronas ja concluidas: a parte do motorista e o valor fixado para os
-- passageiros aprovados dela.
-- ----------------------------------------------------------------------------
UPDATE `carona` c
  JOIN (SELECT idCarona, MAX(valorDevido) AS valor
          FROM `carona_usuario`
         WHERE status = 'aprovado' AND valorDevido > 0
         GROUP BY idCarona) x
    ON x.idCarona = c.idCarona
   SET c.valorMotorista = x.valor
 WHERE c.status = 'concluida' AND c.ativo = 1 AND c.valorMotorista IS NULL;

-- ----------------------------------------------------------------------------
-- E entra no saldoPago de cada motorista.
-- ----------------------------------------------------------------------------
UPDATE `usuario` u
  JOIN (SELECT idMotorista, SUM(valorMotorista) AS total
          FROM `carona`
         WHERE valorMotorista IS NOT NULL
         GROUP BY idMotorista) x
    ON x.idMotorista = u.idUsuario
   SET u.saldoPago = u.saldoPago + x.total;
