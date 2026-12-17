-- Part 3: crowdfunding marketplace.
-- Campaign status changes follow one transition table (src/modules/crowdfunding/campaignStateMachine.js).
-- Contributions are SIMULATED: no money moves. Progress is always summed from VALID contributions.

CREATE TABLE systemSettings (
  settingKey VARCHAR(60) NOT NULL,
  settingValue JSON NOT NULL,
  description VARCHAR(255) NOT NULL,
  updatedBy INT UNSIGNED NULL,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (settingKey),
  CONSTRAINT fk_settings_updated_by FOREIGN KEY (updatedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO systemSettings (settingKey, settingValue, description) VALUES
  ('crowdfunding.minContributionBdt', '1000', 'Smallest simulated contribution, in taka'),
  ('crowdfunding.maxContributionBdt', '100000', 'Largest single simulated contribution, in taka'),
  ('crowdfunding.perInvestorCapBdt', '200000', 'Most one investor can contribute to one campaign, in taka (null = no cap)'),
  ('crowdfunding.allowOverfunding', 'false', 'Allow contributions beyond the target'),
  ('crowdfunding.maxCampaignDays', '120', 'Longest a campaign may stay open, in days');

CREATE TABLE organizerProfiles (
  userId INT UNSIGNED NOT NULL,
  organizationName VARCHAR(150) NOT NULL,
  about TEXT NULL,
  website VARCHAR(255) NULL,
  district VARCHAR(60) NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (userId),
  CONSTRAINT fk_org_profiles_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE campaignCategories (
  code VARCHAR(30) NOT NULL,
  name VARCHAR(60) NOT NULL,
  sortOrder TINYINT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO campaignCategories (code, name, sortOrder) VALUES
  ('SME', 'Small business', 1),
  ('AGRICULTURE', 'Agriculture', 2),
  ('RENEWABLE_ENERGY', 'Renewable energy', 3),
  ('INFRASTRUCTURE', 'Infrastructure', 4);

CREATE TABLE campaigns (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  organizerId INT UNSIGNED NOT NULL,
  title VARCHAR(150) NOT NULL,
  categoryCode VARCHAR(30) NULL,
  summary VARCHAR(300) NULL,
  description TEXT NULL,
  useOfFunds TEXT NULL,
  returnModel TEXT NULL,
  riskDisclosure TEXT NULL,
  district VARCHAR(60) NULL,
  targetAmountBdt DECIMAL(19,2) NULL,
  startDate DATE NULL,
  endDate DATE NULL,
  status ENUM('DRAFT','SUBMITTED','UNDER_REVIEW','CHANGES_REQUESTED','APPROVED','OPEN','FUNDED','UNSUCCESSFUL','COMPLETED','SUSPENDED','REJECTED','CANCELLED') NOT NULL DEFAULT 'DRAFT',
  reviewComment VARCHAR(1000) NULL,
  finalMilestoneAt DATETIME NULL,
  finalMilestoneNote VARCHAR(1000) NULL,
  dataProvenance ENUM('SAMPLE','SOURCED') NOT NULL DEFAULT 'SAMPLE',
  submittedAt DATETIME NULL,
  openedAt DATETIME NULL,
  closedAt DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_campaigns_status (status, endDate),
  KEY idx_campaigns_organizer (organizerId),
  KEY idx_campaigns_category (categoryCode),
  CONSTRAINT fk_campaigns_organizer FOREIGN KEY (organizerId) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_campaigns_category FOREIGN KEY (categoryCode) REFERENCES campaignCategories (code) ON DELETE RESTRICT,
  CONSTRAINT chk_campaigns_target CHECK (targetAmountBdt IS NULL OR targetAmountBdt > 0),
  CONSTRAINT chk_campaigns_dates CHECK (startDate IS NULL OR endDate IS NULL OR endDate >= startDate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every status change, with who made it and why (also written to auditLogs).
CREATE TABLE campaignStatusHistory (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  campaignId INT UNSIGNED NOT NULL,
  fromStatus VARCHAR(20) NULL,
  toStatus VARCHAR(20) NOT NULL,
  actorId INT UNSIGNED NULL,
  actorKind ENUM('OWNER','ADMIN','SYSTEM') NOT NULL,
  comment VARCHAR(1000) NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_campaign_history (campaignId, createdAt),
  CONSTRAINT fk_campaign_history_campaign FOREIGN KEY (campaignId) REFERENCES campaigns (id) ON DELETE CASCADE,
  CONSTRAINT fk_campaign_history_actor FOREIGN KEY (actorId) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE campaignDocuments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  campaignId INT UNSIGNED NOT NULL,
  title VARCHAR(200) NOT NULL,
  docType ENUM('PROPOSAL','FINANCIALS','LICENSE','OTHER') NOT NULL,
  storedFileName VARCHAR(80) NOT NULL,
  originalFileName VARCHAR(255) NOT NULL,
  mimeType VARCHAR(100) NOT NULL,
  sizeBytes INT UNSIGNED NOT NULL,
  uploadedBy INT UNSIGNED NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_campaign_docs_stored (storedFileName),
  KEY idx_campaign_docs_campaign (campaignId),
  CONSTRAINT fk_campaign_docs_campaign FOREIGN KEY (campaignId) REFERENCES campaigns (id) ON DELETE CASCADE,
  CONSTRAINT fk_campaign_docs_user FOREIGN KEY (uploadedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE campaignUpdates (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  campaignId INT UNSIGNED NOT NULL,
  authorId INT UNSIGNED NULL,
  title VARCHAR(150) NOT NULL,
  body TEXT NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_campaign_updates (campaignId, createdAt),
  CONSTRAINT fk_campaign_updates_campaign FOREIGN KEY (campaignId) REFERENCES campaigns (id) ON DELETE CASCADE,
  CONSTRAINT fk_campaign_updates_author FOREIGN KEY (authorId) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per simulated contribution. The same Idempotency-Key from one investor never creates two rows.
CREATE TABLE contributions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  campaignId INT UNSIGNED NOT NULL,
  investorId INT UNSIGNED NOT NULL,
  amountBdt DECIMAL(19,2) NOT NULL,
  status ENUM('VALID','REVERSED') NOT NULL DEFAULT 'VALID',
  idempotencyKey VARCHAR(64) NULL,
  dataProvenance ENUM('SIMULATED','SAMPLE') NOT NULL DEFAULT 'SIMULATED',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_contributions_idempotency (investorId, idempotencyKey),
  KEY idx_contributions_campaign (campaignId, status),
  KEY idx_contributions_investor (investorId, createdAt),
  CONSTRAINT fk_contributions_campaign FOREIGN KEY (campaignId) REFERENCES campaigns (id) ON DELETE RESTRICT,
  CONSTRAINT fk_contributions_investor FOREIGN KEY (investorId) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT chk_contributions_amount CHECK (amountBdt > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
