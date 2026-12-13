-- Append-only audit log. The app has no endpoint to change or delete rows, and the triggers
-- below make the database refuse UPDATE and DELETE too.
CREATE TABLE auditLogs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actorId INT UNSIGNED NULL,
  actorEmail VARCHAR(190) NULL,
  actorRole VARCHAR(60) NULL,
  action VARCHAR(60) NOT NULL,
  targetType VARCHAR(40) NULL,
  targetId VARCHAR(64) NULL,
  outcome ENUM('SUCCESS','DENIED','FAILURE') NOT NULL DEFAULT 'SUCCESS',
  ip VARCHAR(45) NULL,
  metadata JSON NULL,
  occurredAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_audit_occurred (occurredAt),
  KEY idx_audit_actor (actorId),
  KEY idx_audit_action (action),
  KEY idx_audit_target (targetType, targetId)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER trg_audit_logs_no_update BEFORE UPDATE ON auditLogs
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'auditLogs is append-only';

CREATE TRIGGER trg_audit_logs_no_delete BEFORE DELETE ON auditLogs
  FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'auditLogs is append-only';
