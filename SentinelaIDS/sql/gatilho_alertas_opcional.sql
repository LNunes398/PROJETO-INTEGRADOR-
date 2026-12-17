-- OPCIONAL: gatilho que gera notificacao quando um alerta novo e inserido direto na tabela.
-- Importe DEPOIS do schema_hospedagem.sql. Se der erro #1419 (falta de privilegio SUPER),
-- a hospedagem nao permite gatilhos: o sistema continua funcionando, so nao notifica alertas inseridos direto no banco.

DROP TRIGGER IF EXISTS trg_alerts_notificar;
DELIMITER $$
CREATE TRIGGER trg_alerts_notificar
AFTER INSERT ON alerts
FOR EACH ROW
BEGIN
  INSERT INTO notifications (user_id, type, message, link)
  SELECT u.id, 'alerta',
         CONCAT('Novo alerta em ',
                COALESCE((SELECT m.name FROM machines m WHERE m.id = NEW.machine_id), 'máquina removida'),
                ': ', NEW.type),
         'alertas.php'
  FROM users u;
END$$
DELIMITER ;
