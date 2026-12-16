// DATETIME columns are stored in UTC and come back as 'YYYY-MM-DD HH:MM:SS' strings.

/** '2026-12-14 06:05:00' (UTC) -> Date */
function fromDb(value) {
  if (!value) return null;
  return new Date(`${String(value).replace(' ', 'T')}Z`);
}

/** '2026-12-14 06:05:00' (UTC) -> '2026-12-14T06:05:00.000Z', for API responses */
function toIso(value) {
  const d = fromDb(value);
  return d ? d.toISOString() : null;
}

/** Offset of a time zone on a given day, e.g. '+06:00' for Asia/Dhaka. */
function zoneOffset(timeZone, date = new Date()) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName');
  const m = part && part.value.match(/GMT([+-]\d{2}:\d{2})/);
  return m ? m[1] : '+00:00';
}

/** A calendar day in the app time zone -> the UTC instant when it starts. */
function startOfLocalDayUtc(ymd, timeZone) {
  return new Date(`${ymd}T00:00:00${zoneOffset(timeZone, new Date(`${ymd}T12:00:00Z`))}`);
}

module.exports = { fromDb, toIso, startOfLocalDayUtc };
