-- Part 6: AI assistant. Conversations and messages (with what the AI service used, for review),
-- and the state of each approved PDF in the AI service's index.

CREATE TABLE aiConversations (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  userId INT UNSIGNED NOT NULL,
  scopeType ENUM('GENERAL','FUND','CAMPAIGN','PORTFOLIO') NOT NULL DEFAULT 'GENERAL',
  scopeId INT UNSIGNED NULL,
  title VARCHAR(150) NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ai_conversations_user (userId, updatedAt),
  CONSTRAINT fk_ai_conversations_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE aiMessages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  conversationId INT UNSIGNED NOT NULL,
  role ENUM('USER','ASSISTANT') NOT NULL,
  content TEXT NOT NULL,
  language CHAR(2) NULL,
  answer JSON NULL,                -- the structured answer (sections, sources, flags)
  provider VARCHAR(30) NULL,
  model VARCHAR(80) NULL,
  promptVersion VARCHAR(30) NULL,
  chunkIds JSON NULL,
  latencyMs INT UNSIGNED NULL,
  tokensIn INT UNSIGNED NULL,
  tokensOut INT UNSIGNED NULL,
  declined TINYINT(1) NOT NULL DEFAULT 0,
  abstained TINYINT(1) NOT NULL DEFAULT 0,
  dataProvenance ENUM('USER','AI_GENERATED') NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ai_messages_conversation (conversationId, id),
  KEY idx_ai_messages_created (createdAt),
  CONSTRAINT fk_ai_messages_conversation FOREIGN KEY (conversationId) REFERENCES aiConversations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE aiDocumentIndex (
  docKey VARCHAR(40) NOT NULL,    -- fund-doc:12 or campaign-doc:4
  sourceType ENUM('FUND_DOC','CAMPAIGN_DOC') NOT NULL,
  sourceId INT UNSIGNED NOT NULL,
  title VARCHAR(255) NOT NULL,
  sha256 CHAR(64) NOT NULL,
  status ENUM('INDEXED','FAILED') NOT NULL,
  pages INT UNSIGNED NULL,
  chunks INT UNSIGNED NULL,
  injectionFlags INT UNSIGNED NOT NULL DEFAULT 0,
  error VARCHAR(300) NULL,
  indexedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (docKey)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
