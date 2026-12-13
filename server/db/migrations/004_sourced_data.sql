-- Real (SOURCED) fund data: some facts are not published for every fund, so they become optional
-- instead of being guessed. Adds the DSE trading code and the NAV at cost that DSE disclosures include.
ALTER TABLE funds
  ADD COLUMN tradingCode VARCHAR(20) NULL AFTER name,
  ADD UNIQUE KEY uq_funds_trading_code (tradingCode),
  MODIFY riskLevel ENUM('LOW','MODERATE','HIGH') NULL,
  MODIFY inceptionDate DATE NULL;

ALTER TABLE navHistory
  ADD COLUMN navAtCost DECIMAL(19,4) NULL AFTER navValue,
  ADD CONSTRAINT chk_nav_cost_positive CHECK (navAtCost IS NULL OR navAtCost > 0);
