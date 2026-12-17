const { pool } = require('../config/db');

/** System settings, stored as JSON values in systemSettings. Read fresh each time (small table). */
async function getSettings(db = pool, prefix = '') {
  const [rows] = await db.query('SELECT settingKey, settingValue, description, updatedAt FROM systemSettings WHERE settingKey LIKE ? ORDER BY settingKey', [
    `${prefix}%`,
  ]);
  const values = {};
  for (const r of rows) values[r.settingKey] = typeof r.settingValue === 'string' ? JSON.parse(r.settingValue) : r.settingValue;
  return { values, rows };
}

/** The crowdfunding limits in a handy shape. */
async function crowdfundingLimits(db = pool) {
  const { values } = await getSettings(db, 'crowdfunding.');
  return {
    minContributionBdt: Number(values['crowdfunding.minContributionBdt']),
    maxContributionBdt: Number(values['crowdfunding.maxContributionBdt']),
    perInvestorCapBdt: values['crowdfunding.perInvestorCapBdt'] === null ? null : Number(values['crowdfunding.perInvestorCapBdt']),
    allowOverfunding: values['crowdfunding.allowOverfunding'] === true,
    maxCampaignDays: Number(values['crowdfunding.maxCampaignDays']),
  };
}

module.exports = { getSettings, crowdfundingLimits };
