// All user-facing text for the funds pages lives here, so the team can add Bangla later.

export const NOT_AVAILABLE = 'Not available';

export const REASON_TEXT = {
  INSUFFICIENT_HISTORY: 'The published NAV history does not reach back this far.',
  INSUFFICIENT_OBSERVATIONS: 'Needs at least 12 published NAV values.',
  NO_NAV_DATA: 'No NAV has been published yet.',
  NO_OVERLAPPING_PERIOD: 'These funds have no NAV dates in common.',
  NOT_DISCLOSED: 'The cited sources do not give this.',
};

export const reasonText = (code) => REASON_TEXT[code] || REASON_TEXT.NOT_DISCLOSED;

export const GLOSSARY = {
  nav: 'Net asset value (NAV) is the value of one unit: everything the fund owns minus what it owes, divided by the number of units.',
  navMarket: 'NAV at market price values the fund’s holdings at today’s prices. This is the figure charted and used for returns.',
  navCost: 'NAV at cost values the holdings at the price the fund paid for them. A market NAV far below cost means the holdings have lost value.',
  aum: 'Total net assets at market price, as stated in the fund’s published NAV disclosure. 1 crore = 10,000,000.',
  expenseRatio: 'The share of the fund’s assets taken each year to pay its running costs.',
  volatility: 'How much the NAV moves up and down, as a yearly figure. With monthly data points this is a rough guide only.',
  maxDrawdown: 'The largest fall from a high point to a later low point in the published NAVs.',
  priceReturn: 'Calculated from NAV only. Dividends paid out are not added back, so funds that paid dividends look lower than their total return.',
  annualized: 'The steady yearly rate that would give the same total return. Shown only for periods longer than a year.',
  rebased: 'Every fund starts at 100 on the first shared date, so funds with different NAV levels can be compared on one chart.',
  return1Y: 'Change in market NAV over the last 12 months, measured from a published NAV close to the start date.',
  closedEnd: 'Closed-end funds have a fixed number of units that trade on the stock exchange, so their market price can differ from NAV.',
  transparency: 'How much the fund discloses and how recent its NAV is, out of 100. Not an official rating; the formula is on the Methodology page.',
  openEnd: 'Open-end funds issue and buy back units directly at prices based on NAV. They are not traded on the exchange.',
};

export const DISCLAIMER =
  'Information only, for an academic project. Not investment advice. NAVs are as published by the cited sources; check the source before relying on any figure.';
export const DATA_FILE_URL = `${import.meta.env.BASE_URL}bd-mutual-funds.json`;
