-- One-time setup. Run this in phpMyAdmin (SQL tab) while logged in as root.
-- Creates the app database and a dedicated app user.
-- Change the password, and put the same password in server/.env.

CREATE DATABASE IF NOT EXISTS fundbridge
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Two host entries, because XAMPP may see the Node connection as either.
CREATE USER IF NOT EXISTS 'fundbridge_app'@'localhost' IDENTIFIED BY 'change_me_dev_only';
CREATE USER IF NOT EXISTS 'fundbridge_app'@'127.0.0.1' IDENTIFIED BY 'change_me_dev_only';

GRANT ALL PRIVILEGES ON fundbridge.* TO 'fundbridge_app'@'localhost';
GRANT ALL PRIVILEGES ON fundbridge.* TO 'fundbridge_app'@'127.0.0.1';

FLUSH PRIVILEGES;
