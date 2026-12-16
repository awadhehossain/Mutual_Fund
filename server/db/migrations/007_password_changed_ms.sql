-- Millisecond precision for the password-change time, so access tokens signed before a password
-- change are refused even when both happen within the same second.
ALTER TABLE users MODIFY passwordChangedAt DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3);
