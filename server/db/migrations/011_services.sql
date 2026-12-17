-- Part 5: investor services. In-app notifications, complaints (with history and evidence files)
-- and consultations with financial experts (profiles, availability slots, bookings, messages).
-- Times are stored in UTC.

CREATE TABLE notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  userId INT UNSIGNED NOT NULL,
  category ENUM('REQUEST','CONTRIBUTION','CAMPAIGN','CAMPAIGN_UPDATE','NAV','FUND_REVIEW','CONSULTATION','COMPLAINT','SYSTEM') NOT NULL,
  title VARCHAR(150) NOT NULL,
  body VARCHAR(500) NULL,
  link VARCHAR(255) NULL, -- a path inside the app, e.g. /portfolio/requests
  readAt DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notifications_user (userId, readAt, createdAt),
  CONSTRAINT fk_notifications_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT chk_notifications_link CHECK (link IS NULL OR link LIKE '/%')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- complaints ----------

CREATE TABLE complaints (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  userId INT UNSIGNED NOT NULL,
  category ENUM('ACCOUNT','FUND_DATA','CAMPAIGN','REQUEST','CONSULTATION','TECHNICAL','OTHER') NOT NULL,
  subject VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  relatedLink VARCHAR(255) NULL, -- the FundBridge page it is about, e.g. /funds/3
  status ENUM('OPEN','IN_PROGRESS','RESOLVED','WITHDRAWN') NOT NULL DEFAULT 'OPEN',
  assignedTo INT UNSIGNED NULL,
  resolution TEXT NULL,
  resolvedBy INT UNSIGNED NULL,
  resolvedAt DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_complaints_status (status, createdAt),
  KEY idx_complaints_user (userId, createdAt),
  KEY idx_complaints_assignee (assignedTo, status),
  KEY idx_complaints_resolver (resolvedBy),
  CONSTRAINT fk_complaints_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_complaints_assignee FOREIGN KEY (assignedTo) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_complaints_resolver FOREIGN KEY (resolvedBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT chk_complaints_link CHECK (relatedLink IS NULL OR relatedLink LIKE '/%')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The history: every status change, assignment and comment, in order.
CREATE TABLE complaintEvents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  complaintId INT UNSIGNED NOT NULL,
  actorId INT UNSIGNED NULL,
  actorKind ENUM('USER','ADMIN','SYSTEM') NOT NULL,
  kind ENUM('SUBMITTED','ASSIGNED','COMMENT','ATTACHMENT','RESOLVED','REOPENED','WITHDRAWN') NOT NULL,
  fromStatus VARCHAR(20) NULL,
  toStatus VARCHAR(20) NULL,
  body TEXT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_complaint_events (complaintId, id),
  KEY idx_complaint_events_actor (actorId),
  CONSTRAINT fk_complaint_events_complaint FOREIGN KEY (complaintId) REFERENCES complaints (id) ON DELETE CASCADE,
  CONSTRAINT fk_complaint_events_actor FOREIGN KEY (actorId) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE complaintAttachments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  complaintId INT UNSIGNED NOT NULL,
  storedFileName VARCHAR(80) NOT NULL,
  originalFileName VARCHAR(255) NOT NULL,
  mimeType VARCHAR(100) NOT NULL,
  sizeBytes INT UNSIGNED NOT NULL,
  uploadedBy INT UNSIGNED NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_complaint_attachments_stored (storedFileName),
  KEY idx_complaint_attachments (complaintId),
  KEY idx_complaint_attachments_user (uploadedBy),
  CONSTRAINT fk_complaint_attachments_complaint FOREIGN KEY (complaintId) REFERENCES complaints (id) ON DELETE CASCADE,
  CONSTRAINT fk_complaint_attachments_user FOREIGN KEY (uploadedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- consultations ----------

CREATE TABLE expertProfiles (
  userId INT UNSIGNED NOT NULL,
  headline VARCHAR(150) NOT NULL,
  bio TEXT NULL,
  specialties VARCHAR(300) NULL, -- comma-separated, e.g. "Mutual funds, Retirement saving"
  languages VARCHAR(100) NOT NULL DEFAULT 'Bangla, English',
  qualifications VARCHAR(300) NULL,
  sessionMinutes SMALLINT UNSIGNED NOT NULL DEFAULT 30,
  acceptingBookings TINYINT(1) NOT NULL DEFAULT 1,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (userId),
  CONSTRAINT fk_expert_profiles_user FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT chk_expert_profiles_minutes CHECK (sessionMinutes IN (20, 30, 45, 60))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE expertSlots (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  expertId INT UNSIGNED NOT NULL,
  startsAt DATETIME NOT NULL,
  endsAt DATETIME NOT NULL,
  status ENUM('OPEN','BOOKED','WITHDRAWN') NOT NULL DEFAULT 'OPEN',
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_expert_slots_start (expertId, startsAt),
  KEY idx_expert_slots_open (status, startsAt),
  CONSTRAINT fk_expert_slots_expert FOREIGN KEY (expertId) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT chk_expert_slots_times CHECK (endsAt > startsAt)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE consultationBookings (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  slotId INT UNSIGNED NOT NULL,
  expertId INT UNSIGNED NOT NULL,
  investorId INT UNSIGNED NOT NULL,
  topic VARCHAR(150) NOT NULL,
  question TEXT NULL,
  startsAt DATETIME NOT NULL,
  endsAt DATETIME NOT NULL,
  status ENUM('REQUESTED','CONFIRMED','DECLINED','CANCELLED','COMPLETED','EXPIRED') NOT NULL DEFAULT 'REQUESTED',
  meetingLink VARCHAR(255) NULL,
  expertNote VARCHAR(1000) NULL,
  cancelledBy ENUM('INVESTOR','EXPERT') NULL,
  cancelReason VARCHAR(500) NULL,
  confirmedAt DATETIME NULL,
  completedAt DATETIME NULL,
  reminderSentAt DATETIME NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_bookings_investor (investorId, startsAt),
  KEY idx_bookings_expert (expertId, startsAt),
  KEY idx_bookings_slot (slotId),
  KEY idx_bookings_status (status, startsAt),
  CONSTRAINT fk_bookings_slot FOREIGN KEY (slotId) REFERENCES expertSlots (id) ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_expert FOREIGN KEY (expertId) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_investor FOREIGN KEY (investorId) REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT chk_bookings_link CHECK (meetingLink IS NULL OR meetingLink LIKE 'https://%')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE consultationMessages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  bookingId INT UNSIGNED NOT NULL,
  senderId INT UNSIGNED NULL,
  body TEXT NOT NULL,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_consultation_messages (bookingId, id),
  KEY idx_consultation_messages_sender (senderId),
  CONSTRAINT fk_consultation_messages_booking FOREIGN KEY (bookingId) REFERENCES consultationBookings (id) ON DELETE CASCADE,
  CONSTRAINT fk_consultation_messages_sender FOREIGN KEY (senderId) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
