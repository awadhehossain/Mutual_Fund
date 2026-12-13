-- Part 1: identity. Users, roles (a user can hold several), fund manager AMC assignment,
-- refresh tokens (rotating, stored only as SHA-256 hashes) and password-reset tokens.

CREATE TABLE users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email VARCHAR(190) NOT NULL,
  passwordHash VARCHAR(100) NOT NULL,
  fullName VARCHAR(120) NOT NULL,
  phone VARCHAR(20) NULL,
  status ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE',
  failedLoginCount SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  lockedUntil DATETIME NULL,
  lastLoginAt DATETIME NULL,
  passwordChangedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  preferredLanguage ENUM('en','bn') NOT NULL DEFAULT 'en',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_status (status),
  KEY idx_users_name (fullName)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE roles (
  code VARCHAR(20) NOT NULL,
  name VARCHAR(60) NOT NULL,
  description VARCHAR(255) NOT NULL,
  PRIMARY KEY (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO roles (code, name, description) VALUES
  ('INVESTOR', 'Investor', 'Browses funds and campaigns, makes simulated requests and contributions, sees their own portfolio.'),
  ('ADMIN', 'Platform administrator', 'Manages users and roles, reviews funds, campaigns and requests, reads the audit log.'),
  ('FUND_MANAGER', 'Fund manager', 'Edits the funds of their assigned AMC, submits NAV data and uploads fund documents.'),
  ('ORGANIZER', 'Project organizer', 'Creates and edits their own crowdfunding campaigns and posts updates.'),
  ('EXPERT', 'Financial expert', 'Manages their profile and availability and accepts consultation bookings.');

CREATE TABLE userRoles (
  userId INT UNSIGNED NOT NULL,
  roleCode VARCHAR(20) NOT NULL,
  grantedBy INT UNSIGNED NULL,
  grantedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (userId, roleCode),
  KEY idx_user_roles_role (roleCode),
  KEY idx_user_roles_granted_by (grantedBy),
  CONSTRAINT fk_user_roles_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_user_roles_role FOREIGN KEY (roleCode) REFERENCES roles (code) ON DELETE RESTRICT,
  CONSTRAINT fk_user_roles_granted_by FOREIGN KEY (grantedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A fund manager works for one AMC; funds.amcName must match it for them to edit a fund.
CREATE TABLE fundManagerProfiles (
  userId INT UNSIGNED NOT NULL,
  amcName VARCHAR(150) NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (userId),
  KEY idx_fm_profiles_amc (amcName),
  CONSTRAINT fk_fm_profiles_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Refresh tokens rotate on every use. A family links one sign-in's chain of tokens:
-- if an already-used token comes back, the whole family is revoked (token theft signal).
CREATE TABLE refreshTokens (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  userId INT UNSIGNED NOT NULL,
  familyId CHAR(36) NOT NULL,
  tokenHash CHAR(64) NOT NULL,
  expiresAt DATETIME NOT NULL,
  revokedAt DATETIME NULL,
  replacedById BIGINT UNSIGNED NULL,
  userAgent VARCHAR(255) NULL,
  ip VARCHAR(45) NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_refresh_tokens_hash (tokenHash),
  KEY idx_refresh_tokens_user (userId),
  KEY idx_refresh_tokens_family (familyId),
  CONSTRAINT fk_refresh_tokens_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE passwordResetTokens (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  userId INT UNSIGNED NOT NULL,
  tokenHash CHAR(64) NOT NULL,
  expiresAt DATETIME NOT NULL,
  usedAt DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reset_tokens_hash (tokenHash),
  KEY idx_reset_tokens_user (userId),
  CONSTRAINT fk_reset_tokens_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
