import { Link } from 'react-router';
import { PageShell } from '../../../components/Motion';

// Must match server/src/modules/funds/transparency.js.
const ITEMS = [
  'Investment objective',
  'Launch date',
  'Expense ratio',
  'Risk rating',
  'Benchmark',
  'Minimum investment',
  'Net assets',
  'NAV at cost',
  'At least one fund document',
  'Dividend history',
];
const FRESHNESS = [
  ['7 days or less', 40],
  ['8 to 14 days', 30],
  ['15 to 31 days', 20],
  ['32 to 90 days', 10],
  ['Older, or no NAV', 0],
];

export default function MethodologyPage() {
  return (
    <PageShell className="wrap max-w-3xl pb-28 pt-8 sm:pt-12">
      <h1 className="text-4xl sm:text-5xl">How the numbers are worked out</h1>
      <p className="mt-4 text-lg text-ink/80">FundBridge shows facts as published and a few calculations on top of them. This page explains the calculations.</p>

      <section aria-labelledby="t-heading" className="cert mt-10 p-6 sm:p-8">
        <h2 id="t-heading" className="text-3xl">Transparency score</h2>
        <p className="mt-2 text-ink/80">
          A score from 0 to 100 for how much a fund discloses and how recent its NAV is. It is <strong>not an official rating</strong> and says
          nothing about whether a fund is a good investment.
        </p>
        <h3 className="mt-6 font-sans text-base font-semibold">Disclosure: up to 60 points</h3>
        <p className="mt-1 text-sm text-ink/80">6 points for each of these the fund has published:</p>
        <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {ITEMS.map((i) => (
            <li key={i} className="flex items-center gap-2">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-brass" />
              {i}
            </li>
          ))}
        </ul>
        <h3 className="mt-6 font-sans text-base font-semibold">Freshness: up to 40 points</h3>
        <p className="mt-1 text-sm text-ink/80">By the age of the latest published NAV, counted in days in Bangladesh time:</p>
        <table className="mt-3 w-full max-w-sm text-sm">
          <caption className="sr-only">Freshness points by age of the latest NAV</caption>
          <tbody>
            {FRESHNESS.map(([age, pts]) => (
              <tr key={age} className="border-b border-line/60 last:border-0">
                <th scope="row" className="py-1.5 text-left font-normal">{age}</th>
                <td className="num py-1.5 text-right font-semibold">{pts}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-4 rounded-lg bg-paper-2/70 p-3 text-sm">
          <strong>Score</strong> = 6 × (items disclosed) + freshness points. Example: a fund that discloses 4 items and whose NAV is 5 days old
          scores 6 × 4 + 40 = 64.
        </p>
      </section>

      <section aria-labelledby="r-heading" className="cert mt-6 p-6 sm:p-8">
        <h2 id="r-heading" className="text-3xl">Returns and risk</h2>
        <ul className="mt-3 space-y-2 text-ink/80">
          <li>
            <strong>Period return</strong> = latest NAV ÷ NAV at the start of the period − 1, using market NAV. It is a price return: dividends
            are not added back.
          </li>
          <li>
            The start NAV must be close to the start date: within 10 days for periods up to 3 months, within 31 days for longer ones. Otherwise
            the return shows &ldquo;Not available&rdquo;.
          </li>
          <li>
            <strong>Per-year figures</strong> are shown only for periods longer than a year: (end ÷ start)<sup>365 ÷ days</sup> − 1.
          </li>
          <li>
            <strong>Largest fall</strong> is the biggest drop from a high point to a later low point. <strong>Volatility</strong> is the yearly
            spread of NAV changes and needs at least 12 NAVs.
          </li>
        </ul>
      </section>

      <section aria-labelledby="d-heading" className="cert mt-6 p-6 sm:p-8">
        <h2 id="d-heading" className="text-3xl">Where data comes from</h2>
        <p className="mt-2 text-ink/80">
          NAVs come from DSE disclosures, Bank Asia Securities weekly reviews and the asset managers&rsquo; websites; each one shows its source
          on the fund page. NAVs a fund manager enters appear only after an administrator approves them. Funds marked &ldquo;Sample data&rdquo;
          are made up for demonstrations.
        </p>
        <Link to="/funds" className="btn btn-brass mt-5">
          Browse the funds
        </Link>
      </section>
    </PageShell>
  );
}
