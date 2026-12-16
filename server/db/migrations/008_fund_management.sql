-- Part 2: fund management.
--  * funds: who created/changed a fund, and the "submitted for review" state a fund manager sets.
--  * navSubmissions: NAV values a fund manager sends in. They stay here until an administrator
--    approves them (then they are copied to navHistory) or rejects them: the four-eyes rule.
--  * fundWatchlists, fundDividends, amcProfiles.

ALTER TABLE funds
  ADD COLUMN reviewRequestedAt DATETIME NULL AFTER status,
  ADD COLUMN reviewNote VARCHAR(500) NULL AFTER reviewRequestedAt,
  ADD COLUMN createdBy INT UNSIGNED NULL AFTER sourceNote,
  ADD COLUMN updatedBy INT UNSIGNED NULL AFTER createdBy,
  ADD KEY idx_funds_review (status, reviewRequestedAt),
  ADD CONSTRAINT fk_funds_created_by FOREIGN KEY (createdBy) REFERENCES users (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_funds_updated_by FOREIGN KEY (updatedBy) REFERENCES users (id) ON DELETE SET NULL;

CREATE TABLE navSubmissions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  fundId INT UNSIGNED NOT NULL,
  batchId CHAR(36) NOT NULL,
  navDate DATE NOT NULL,
  navValue DECIMAL(19,4) NOT NULL,
  navAtCost DECIMAL(19,4) NULL,
  source VARCHAR(255) NULL,
  status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
  submittedBy INT UNSIGNED NULL,
  submittedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewedBy INT UNSIGNED NULL,
  reviewedAt DATETIME NULL,
  reviewNote VARCHAR(500) NULL,
  PRIMARY KEY (id),
  KEY idx_nav_sub_status (status, submittedAt),
  KEY idx_nav_sub_fund_date (fundId, navDate),
  KEY idx_nav_sub_batch (batchId),
  CONSTRAINT fk_nav_sub_fund FOREIGN KEY (fundId) REFERENCES funds (id) ON DELETE RESTRICT,
  CONSTRAINT fk_nav_sub_submitted_by FOREIGN KEY (submittedBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_nav_sub_reviewed_by FOREIGN KEY (reviewedBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_nav_sub_value CHECK (navValue > 0),
  CONSTRAINT chk_nav_sub_cost CHECK (navAtCost IS NULL OR navAtCost > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE fundWatchlists (
  userId INT UNSIGNED NOT NULL,
  fundId INT UNSIGNED NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (userId, fundId),
  KEY idx_watchlist_fund (fundId),
  CONSTRAINT fk_watchlist_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_watchlist_fund FOREIGN KEY (fundId) REFERENCES funds (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dividends as the fund declared them: a rate (per cent of face value) for a financial year.
CREATE TABLE fundDividends (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  fundId INT UNSIGNED NOT NULL,
  financialYear CHAR(7) NOT NULL,
  ratePct DECIMAL(7,2) NOT NULL,
  kind ENUM('CASH','REINVESTMENT','NOT_STATED') NOT NULL DEFAULT 'NOT_STATED',
  recordDate DATE NULL,
  note VARCHAR(255) NULL,
  source VARCHAR(255) NULL,
  sourceUrl VARCHAR(500) NULL,
  dataProvenance ENUM('SAMPLE','SOURCED') NOT NULL DEFAULT 'SAMPLE',
  createdBy INT UNSIGNED NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_dividends_fund_year (fundId, financialYear),
  CONSTRAINT fk_dividends_fund FOREIGN KEY (fundId) REFERENCES funds (id) ON DELETE RESTRICT,
  CONSTRAINT fk_dividends_created_by FOREIGN KEY (createdBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_dividends_rate CHECK (ratePct >= 0 AND ratePct <= 1000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Extra facts about an asset management company, keyed by the name used on funds.amcName.
CREATE TABLE amcProfiles (
  name VARCHAR(150) NOT NULL,
  fullName VARCHAR(200) NULL,
  website VARCHAR(255) NULL,
  sourceNote VARCHAR(255) NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
