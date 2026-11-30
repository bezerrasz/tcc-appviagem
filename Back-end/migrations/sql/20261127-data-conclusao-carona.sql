-- ============================================================================
-- Data de conclusao da carona (usada no extrato por periodo)
-- (equivalente SQL da migration 20261127130000-add-data-conclusao-to-carona).
-- MySQL. Aplicar uma unica vez.
-- ============================================================================

ALTER TABLE `carona`
  ADD COLUMN `dataConclusao` DATETIME NULL;

-- Caronas ja concluidas: usa a data da propria carona como aproximacao.
UPDATE `carona`
   SET dataConclusao = data
 WHERE status = 'concluida' AND dataConclusao IS NULL;
