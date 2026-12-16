/** Turns common MySQL/MariaDB connection errors into a helpful hint for XAMPP users. */
function explainDbError(err) {
  switch (err && err.code) {
    case 'ECONNREFUSED':
      return 'Cannot reach the database. Is MySQL started in the XAMPP Control Panel? Check DB_HOST (use 127.0.0.1) and DB_PORT in .env.';
    case 'ER_ACCESS_DENIED_ERROR':
      return 'Database login failed. Check DB_USER and DB_PASSWORD in .env, and that you ran db/setup.sql.';
    case 'ER_BAD_DB_ERROR':
      return 'The database does not exist. Run db/setup.sql in phpMyAdmin first, then check DB_NAME in .env.';
    case 'ER_NO_SUCH_TABLE':
      return 'A table is missing. Run "npm run db:migrate".';
    case 'ER_DBACCESS_DENIED_ERROR':
      return 'The app user has no rights on this database. Re-run the GRANT lines in db/setup.sql.';
    default:
      return null;
  }
}

module.exports = { explainDbError };
