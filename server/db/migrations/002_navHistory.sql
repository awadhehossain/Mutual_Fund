-- Dated NAV observations. One row per fund per date.
CREATE TABLE IF NOT EXISTS navHistory (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  fundId          INT UNSIGNED NOT NULL,
  navDate         DATE NOT NULL,
  navValue        DECIMAL(19,4) NOT NULL,
  source          VARCHAR(255) NULL,
  dataProvenance  ENUM('SAMPLE','SOURCED') NOT NULL DEFAULT 'SAMPLE',
  createdBy       INT UNSIGNED NULL,
  createdAt       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- Also serves as the index for "fund X between date A and B" queries.
  UNIQUE KEY uq_nav_fund_date (fundId, navDate),
  CONSTRAINT fk_nav_fund FOREIGN KEY (fundId) REFERENCES funds (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT chk_nav_positive CHECK (navValue > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
