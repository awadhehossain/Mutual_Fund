-- Part 4: simulated investment and withdrawal requests, holdings and the transaction ledger.
-- Everything here is SIMULATED (or SAMPLE for seeded demo rows): no money or units really exist.
-- Units use 6 decimal places, rounded half-even; money uses DECIMAL(19,2) in BDT.

INSERT INTO systemSettings (settingKey, settingValue, description) VALUES
  ('portfolio.minRequestBdt', '1000', 'Smallest simulated investment request, in taka (a fund''s own minimum applies if higher)'),
  ('portfolio.maxRequestBdt', '1000000', 'Largest simulated investment request, in taka');

CREATE TABLE investmentRequests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  userId INT UNSIGNED NOT NULL,
  fundId INT UNSIGNED NOT NULL,
  amountBdt DECIMAL(19,2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'BDT',
  requestDate DATE NOT NULL, -- Bangladesh calendar day the request was made
  status ENUM('PENDING_REVIEW','APPROVED','REJECTED','CANCELLED') NOT NULL DEFAULT 'PENDING_REVIEW',
  idempotencyKey CHAR(36) NOT NULL,
  -- Filled on approval, so the valuation can be reproduced later:
  navValue DECIMAL(19,4) NULL,
  navDate DATE NULL,
  units DECIMAL(24,6) NULL,
  reviewedBy INT UNSIGNED NULL,
  reviewedAt DATETIME NULL,
  reviewNote VARCHAR(500) NULL,
  cancelledAt DATETIME NULL,
  dataProvenance ENUM('SIMULATED','SAMPLE') NOT NULL DEFAULT 'SIMULATED',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_investment_requests_idem (userId, idempotencyKey),
  KEY idx_investment_requests_status (status, createdAt),
  KEY idx_investment_requests_user (userId, createdAt),
  KEY idx_investment_requests_fund (fundId),
  KEY idx_investment_requests_reviewer (reviewedBy),
  CONSTRAINT fk_investment_requests_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_investment_requests_fund FOREIGN KEY (fundId) REFERENCES funds (id) ON DELETE RESTRICT,
  CONSTRAINT fk_investment_requests_reviewer FOREIGN KEY (reviewedBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_investment_requests_amount CHECK (amountBdt > 0),
  CONSTRAINT chk_investment_requests_currency CHECK (currency = 'BDT'),
  CONSTRAINT chk_investment_requests_units CHECK (units IS NULL OR units > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE withdrawalRequests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  userId INT UNSIGNED NOT NULL,
  fundId INT UNSIGNED NOT NULL,
  units DECIMAL(24,6) NOT NULL,
  requestDate DATE NOT NULL,
  status ENUM('PENDING_REVIEW','APPROVED','REJECTED','CANCELLED') NOT NULL DEFAULT 'PENDING_REVIEW',
  idempotencyKey CHAR(36) NOT NULL,
  navValue DECIMAL(19,4) NULL,
  navDate DATE NULL,
  amountBdt DECIMAL(19,2) NULL,
  currency CHAR(3) NOT NULL DEFAULT 'BDT',
  reviewedBy INT UNSIGNED NULL,
  reviewedAt DATETIME NULL,
  reviewNote VARCHAR(500) NULL,
  cancelledAt DATETIME NULL,
  dataProvenance ENUM('SIMULATED','SAMPLE') NOT NULL DEFAULT 'SIMULATED',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_withdrawal_requests_idem (userId, idempotencyKey),
  KEY idx_withdrawal_requests_status (status, createdAt),
  KEY idx_withdrawal_requests_user (userId, createdAt),
  KEY idx_withdrawal_requests_fund (fundId),
  KEY idx_withdrawal_requests_reviewer (reviewedBy),
  CONSTRAINT fk_withdrawal_requests_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_withdrawal_requests_fund FOREIGN KEY (fundId) REFERENCES funds (id) ON DELETE RESTRICT,
  CONSTRAINT fk_withdrawal_requests_reviewer FOREIGN KEY (reviewedBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_withdrawal_requests_units CHECK (units > 0),
  CONSTRAINT chk_withdrawal_requests_currency CHECK (currency = 'BDT')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per investor and fund. costBdt is the remaining cost of the units held (average cost method).
CREATE TABLE fundHoldings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  userId INT UNSIGNED NOT NULL,
  fundId INT UNSIGNED NOT NULL,
  units DECIMAL(24,6) NOT NULL DEFAULT 0,
  costBdt DECIMAL(19,2) NOT NULL DEFAULT 0,
  dataProvenance ENUM('SIMULATED','SAMPLE') NOT NULL DEFAULT 'SIMULATED',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_fund_holdings_user_fund (userId, fundId),
  KEY idx_fund_holdings_fund (fundId),
  CONSTRAINT fk_fund_holdings_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_fund_holdings_fund FOREIGN KEY (fundId) REFERENCES funds (id) ON DELETE RESTRICT,
  CONSTRAINT chk_fund_holdings_units CHECK (units >= 0),
  CONSTRAINT chk_fund_holdings_cost CHECK (costBdt >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The ledger: one row per approved request. Append-only, like the audit log.
CREATE TABLE transactionEvents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  userId INT UNSIGNED NOT NULL,
  fundId INT UNSIGNED NOT NULL,
  kind ENUM('INVESTMENT','WITHDRAWAL') NOT NULL,
  investmentRequestId INT UNSIGNED NULL,
  withdrawalRequestId INT UNSIGNED NULL,
  units DECIMAL(24,6) NOT NULL,
  amountBdt DECIMAL(19,2) NOT NULL,
  navValue DECIMAL(19,4) NOT NULL,
  navDate DATE NOT NULL,
  effectiveDate DATE NOT NULL,
  costChangeBdt DECIMAL(19,2) NOT NULL, -- + cost added by an investment, - cost removed by a withdrawal
  realizedGainBdt DECIMAL(19,2) NULL,   -- withdrawals only: amount - cost removed
  unitsAfter DECIMAL(24,6) NOT NULL,
  costAfterBdt DECIMAL(19,2) NOT NULL,
  dataProvenance ENUM('SIMULATED','SAMPLE') NOT NULL DEFAULT 'SIMULATED',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tx_investment_request (investmentRequestId),
  UNIQUE KEY uq_tx_withdrawal_request (withdrawalRequestId),
  KEY idx_tx_user (userId, effectiveDate),
  KEY idx_tx_fund (fundId),
  CONSTRAINT fk_tx_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_tx_fund FOREIGN KEY (fundId) REFERENCES funds (id) ON DELETE RESTRICT,
  CONSTRAINT fk_tx_investment FOREIGN KEY (investmentRequestId) REFERENCES investmentRequests (id) ON DELETE RESTRICT,
  CONSTRAINT fk_tx_withdrawal FOREIGN KEY (withdrawalRequestId) REFERENCES withdrawalRequests (id) ON DELETE RESTRICT,
  CONSTRAINT chk_tx_units CHECK (units > 0),
  CONSTRAINT chk_tx_one_request CHECK ((investmentRequestId IS NULL) <> (withdrawalRequestId IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TRIGGER trg_tx_events_no_update BEFORE UPDATE ON transactionEvents FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'transactionEvents is append-only';

CREATE TRIGGER trg_tx_events_no_delete BEFORE DELETE ON transactionEvents FOR EACH ROW
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'transactionEvents is append-only';
