-- Sentinela IDS - schema para HOSPEDAGEM (banco piprojeto5 ja existe).
-- Importe pelo phpMyAdmin: clique no banco 'piprojeto5' > aba Importar.
-- Sem CREATE DATABASE/USE e sem dados de exemplo.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS locations (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(80) NOT NULL UNIQUE,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO locations (name) VALUES
  ('Lab de Redes'),
  ('TI'),
  ('Secretaria'),
  ('Diretoria'),
  ('Sala dos Professores'),
  ('Biblioteca'),
  ('Outro')
ON DUPLICATE KEY UPDATE name = name;

CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  uuid          CHAR(36) UNIQUE,
  name          VARCHAR(100),
  last_name     VARCHAR(100),
  username      VARCHAR(50)  NOT NULL UNIQUE,
  email         VARCHAR(120) UNIQUE,
  password      VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS machines (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  ip            VARCHAR(45)  NOT NULL,
  hostname      VARCHAR(255),
  mac           VARCHAR(17),
  so            VARCHAR(100),
  location_id   INT,
  status        ENUM('online', 'alerta', 'offline') NOT NULL DEFAULT 'online',
  last_seen     TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_machines_location
    FOREIGN KEY (location_id) REFERENCES locations(id)
    ON DELETE SET NULL,
  UNIQUE KEY uq_machines_ip (ip)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS alerts (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  machine_id    INT NOT NULL,
  source_ip     VARCHAR(45),
  source_mac    VARCHAR(17),
  source_so     VARCHAR(100),
  dest_ip       VARCHAR(45),
  type          VARCHAR(150) NOT NULL,
  port          VARCHAR(50),
  syn_count     INT DEFAULT 0,
  status        ENUM('aberto', 'resolvido') NOT NULL DEFAULT 'aberto',
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_alerts_machine
    FOREIGN KEY (machine_id) REFERENCES machines(id)
    ON DELETE CASCADE,
  INDEX idx_alerts_machine (machine_id),
  INDEX idx_alerts_created_at (created_at),
  INDEX idx_alerts_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT NOT NULL,
  actor_id      INT NULL,
  actor_name    VARCHAR(100) NULL,
  type          VARCHAR(20)  NOT NULL DEFAULT 'sistema',
  message       VARCHAR(255) NOT NULL,
  link          VARCHAR(120) NULL,
  is_read       TINYINT(1)   NOT NULL DEFAULT 0,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  read_at       TIMESTAMP NULL DEFAULT NULL,
  CONSTRAINT fk_notif_user
    FOREIGN KEY (user_id)  REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notif_actor
    FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_notif_user_read (user_id, is_read, created_at)
) ENGINE=InnoDB;

