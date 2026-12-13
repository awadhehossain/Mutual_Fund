import { useMemo } from 'react';
import { motion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { formatDate, formatNav, toNumber } from '../../../lib/format';
import { DATA_FILE_URL, DISCLAIMER } from '../../../lib/strings';
import { ReturnValue, SkeletonBlock } from '../components/Bits';
import { FundCard } from '../components/FundResults';
import { Rosette } from '../../../components/Guilloche';
import HeroIllustration from '../components/HeroIllustration';
import { EASE, PageShell } from '../../../components/Motion';
import { useFund, useFunds } from '../hooks/useFundsQueries';

/** The source file is also the reference list for this page, so the page can't drift from it. */
function useSourceFile() {
  return useQuery({
    queryKey: ['source-file'],
    queryFn: async () => {
      const res = await fetch(DATA_FILE_URL);
      if (!res.ok) throw new Error('The source data file could not be loaded.');
      return res.json();
    },
    staleTime: Infinity,
  });
}

function Hero({ funds }) {
  const closed = funds.filter((f) => f.fundType === 'CLOSED_END');
  const open = funds.filter((f) => f.fundType === 'OPEN_END');
  const latestClosed = closed.map((f) => f.latestNavDate).sort().at(-1);
  const latestOpen = open.map((f) => f.latestNavDate).sort().at(-1);
  return (
    <section className="wrap grid items-center gap-10 pb-14 pt-10 sm:pt-14 lg:grid-cols-[1.02fr_1fr] lg:gap-14">
      <div>
        <p lang="bn" className="font-bangla text-lg text-note">
          মিউচুয়াল ফান্ড, আসল তথ্য আর সূত্রসহ
        </p>
        <h1 className="mt-3 text-[2.6rem] leading-[1.05] sm:text-[3.4rem] lg:text-[3.9rem]">
          Bangladesh&rsquo;s mutual funds, with every NAV traced to where it was published.
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink/80">
          {funds.length ? (
            <>
              {closed.length} closed-end funds traded on the Dhaka Stock Exchange and {open.length} open-end funds, with net asset values taken
              from DSE disclosures, Bank Asia Securities weekly reviews and the asset managers&rsquo; own websites.
            </>
          ) : (
            'Net asset values taken from DSE disclosures, Bank Asia Securities weekly reviews and the asset managers’ own websites.'
          )}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/funds" className="btn btn-brass">
            Browse the funds
          </Link>
          <a href={DATA_FILE_URL} download="bd-mutual-funds.json" className="btn btn-line">
            Download the source data
          </a>
        </div>
        {latestClosed && (
          <p className="mt-6 text-sm text-muted">
            Latest NAVs: {formatDate(latestClosed)} for listed funds{latestOpen ? `, ${formatDate(latestOpen)} for open-end funds` : ''}.
          </p>
        )}
      </div>
      <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: EASE }}>
        <HeroIllustration />
      </motion.div>
    </section>
  );
}

/** Every fund on one dark board, like an exchange's price display. */
function NavBoard({ funds, isLoading }) {
  return (
    <section aria-labelledby="board-heading" className="bg-deep text-paper">
      <div className="wrap py-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="board-heading" className="text-3xl text-[#f3ead0]">
              Latest published NAV per unit
            </h2>
            <p className="mt-2 max-w-2xl text-mint">Market-price NAV in taka, with the change over the last 12 months where a year of NAVs is published.</p>
          </div>
          <Link to="/funds?view=table" className="btn btn-ghost btn-sm">
            Open as a table
          </Link>
        </div>
        <ul className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-brass-2/25 bg-brass-2/20 lg:grid-cols-4">
          {isLoading
            ? Array.from({ length: 8 }, (_, i) => (
                <li key={i} className="bg-deep p-4">
                  <SkeletonBlock className="h-14 opacity-20" />
                </li>
              ))
            : funds.map((f, i) => (
                <motion.li
                  key={f.id}
                  initial={{ opacity: 0 }}
                  whileInView={{ opacity: 1 }}
                  viewport={{ once: true, margin: '-40px' }}
                  transition={{ delay: (i % 8) * 0.04, duration: 0.4 }}
                  className="min-w-0 bg-deep"
                >
                  <Link to={`/funds/${f.id}`} className="group flex h-full min-w-0 flex-col gap-1 p-3 transition-colors hover:bg-deep-2 focus-visible:bg-deep-2 sm:p-4">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold tracking-wide text-brass-2">{f.tradingCode || 'Open-end'}</span>
                      <span className="hidden shrink-0 text-xs text-mint/80 sm:inline">{formatDate(f.latestNavDate)}</span>
                    </span>
                    <span className="truncate text-xs text-mint/80 group-hover:text-mint">{f.tradingCode ? f.name : f.name.replace(/^Capitec /, '')}</span>
                    <span className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="num font-display text-2xl text-[#f3ead0]">{formatNav(f.latestNav)}</span>
                      <span className="text-xs sm:text-sm [&_.text-gain]:text-[#7fe0a5] [&_.text-loss]:text-[#ff9b8f] [&_.text-muted]:text-mint/60">
                        {f.return1YPct !== null ? <ReturnValue value={f.return1YPct} /> : <span className="text-mint/60">under a year of data</span>}
                      </span>
                    </span>
                  </Link>
                </motion.li>
              ))}
        </ul>
      </div>
    </section>
  );
}

const STEPS = [
  {
    title: 'Many people buy units',
    text: 'Each investor’s taka buys units of the fund. A closed-end fund sold its units once and they now trade on the DSE. An open-end fund sells and buys back units on working days.',
  },
  {
    title: 'A manager invests the pool',
    text: 'The asset management company invests the pooled money in listed shares, bonds and bank deposits, within rules set by the Bangladesh Securities and Exchange Commission.',
  },
  {
    title: 'NAV is published',
    text: 'The fund’s assets minus its liabilities, divided by the number of units, gives the NAV per unit. Listed funds disclose it through the DSE, and asset managers post it on their websites.',
  },
];

function HowItWorks() {
  return (
    <section aria-labelledby="how-heading" className="wrap py-16">
      <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <h2 id="how-heading" className="text-4xl">
            How a mutual fund works
          </h2>
          <p className="mt-4 max-w-md text-ink/80">
            A fund turns many small amounts into one portfolio. What you own is a number of units, and what each unit is worth is its NAV.
          </p>
          <Rosette size={150} className="mt-8 hidden opacity-80 lg:block" />
        </div>
        <ol className="relative space-y-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="cert grid grid-cols-[auto_1fr] gap-5 p-6">
              <span
                aria-hidden="true"
                className="grid h-12 w-12 place-items-center rounded-full border-[1.5px] border-brass bg-[#fbf3de] font-display text-xl text-brass-ink"
              >
                {i + 1}
              </span>
              <div>
                <h3 className="text-xl">{s.title}</h3>
                <p className="mt-1.5 text-ink/80">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/** Two real funds that show why market NAV and cost NAV can be far apart, in both directions. */
function MarketVsCost({ funds }) {
  const pick = (code) => funds.find((f) => f.tradingCode === code);
  const below = pick('FBFIF');
  const above = pick('GRAMEENS2');
  const a = useFund(below?.id);
  const b = useFund(above?.id);
  const rows = [a.data, b.data].filter(Boolean);
  if (!below || !above) return null;
  const max = Math.max(...rows.flatMap((f) => [toNumber(f.latestNav), toNumber(f.latestNavAtCost)]), 1);
  return (
    <section aria-labelledby="mvc-heading" className="border-y border-line bg-paper-2/60">
      <div className="wrap grid gap-10 py-16 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <h2 id="mvc-heading" className="text-4xl">
            Market NAV and cost NAV
          </h2>
          <p className="mt-4 max-w-md text-ink/80">
            Funds publish two NAVs. Market NAV values the holdings at today&rsquo;s prices; cost NAV at what the fund paid for them. The gap shows
            whether the holdings have gained or lost value since they were bought.
          </p>
        </div>
        <div className="space-y-4">
          {rows.length < 2 ? (
            <SkeletonBlock className="h-64" />
          ) : (
            rows.map((f) => {
              const m = toNumber(f.latestNav);
              const c = toNumber(f.latestNavAtCost);
              const gap = Number(((m / c - 1) * 100).toFixed(1));
              return (
                <article key={f.id} className="cert p-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-xl">
                      <Link to={`/funds/${f.id}`} className="hover:underline">
                        {f.name}
                      </Link>
                    </h3>
                    <span className="chip chip-code">{f.tradingCode}</span>
                  </div>
                  <dl className="mt-5 space-y-3">
                    {[
                      ['Market NAV', m, 'bg-note'],
                      ['Cost NAV', c, 'bg-brass'],
                    ].map(([label, v, color]) => (
                      <div key={label} className="grid grid-cols-[6.5rem_1fr_4rem] items-center gap-3">
                        <dt className="text-sm text-muted">{label}</dt>
                        <dd className="h-3 rounded-full bg-paper-2">
                          <motion.span
                            className={`block h-full origin-left rounded-full ${color}`}
                            style={{ width: `${(v / max) * 100}%` }}
                            initial={{ scaleX: 0 }}
                            whileInView={{ scaleX: 1 }}
                            viewport={{ once: true }}
                            transition={{ duration: 0.9, ease: EASE }}
                          />
                        </dd>
                        <dd className="num text-right font-semibold">{formatNav(v)}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-4 text-sm text-ink/80">
                    Market NAV is {Math.abs(gap)}% {gap < 0 ? 'below' : 'above'} cost. {f.latestNavSource}.
                  </p>
                </article>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}

function Largest({ funds }) {
  const largest = useMemo(
    () => [...funds].filter((f) => f.aumBdt).sort((x, y) => Number(y.aumBdt) - Number(x.aumBdt)).slice(0, 3),
    [funds],
  );
  if (!largest.length) return null;
  return (
    <section aria-labelledby="largest-heading" className="wrap py-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="largest-heading" className="text-4xl">
            The three largest funds by net assets
          </h2>
          <p className="mt-3 text-ink/80">Ordered by total net assets at market price in the latest DSE disclosure. Size is not a measure of quality.</p>
        </div>
        <Link to="/funds?sort=aum&order=desc" className="btn btn-line btn-sm">
          See all funds by size
        </Link>
      </div>
      <div className="mt-8 grid gap-5 md:grid-cols-3">
        {largest.map((f, i) => (
          <FundCard key={f.id} fund={f} index={i} />
        ))}
      </div>
    </section>
  );
}

function Sources() {
  const { data, isLoading } = useSourceFile();
  const groups = useMemo(() => {
    if (!data) return [];
    const byPublisher = new Map();
    for (const s of Object.values(data.sources)) {
      if (!byPublisher.has(s.publisher)) byPublisher.set(s.publisher, { publisher: s.publisher, dates: [], urls: [], rows: 0 });
      byPublisher.get(s.publisher).urls.push(s);
    }
    for (const f of data.funds) {
      for (const r of f.navHistory) {
        const g = byPublisher.get(data.sources[r.source].publisher);
        g.dates.push(r.navDate);
        g.rows += 1;
      }
    }
    return [...byPublisher.values()];
  }, [data]);
  const navRows = data ? data.funds.reduce((n, f) => n + f.navHistory.length, 0) : 0;
  return (
    <section aria-labelledby="sources-heading" className="wrap pb-20 pt-4">
      <div className="cert-deep overflow-hidden p-6 sm:p-10">
        <Rosette size={360} tone="deep" className="pointer-events-none absolute -bottom-36 -right-24 opacity-30" />
        <div className="relative grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <h2 id="sources-heading" className="text-4xl text-[#f3ead0]">
              Where the numbers come from
            </h2>
            <p className="mt-4 text-mint">
              {data
                ? `${navRows} NAV records for ${data.funds.length} funds, each with its source and date. Nothing is estimated or filled in: if a source doesn’t give a figure, the app says “Not available”.`
                : 'Every NAV record carries its source and date. Nothing is estimated or filled in.'}
            </p>
            {data?.excludedRows?.length > 0 && (
              <p className="mt-3 text-sm text-mint/80">
                {data.excludedRows.length} published rows were left out because their net assets and NAV did not agree with the fund&rsquo;s unit
                count. They are listed in the file.
              </p>
            )}
            <a href={DATA_FILE_URL} download="bd-mutual-funds.json" className="btn btn-brass mt-6">
              Download bd-mutual-funds.json
            </a>
          </div>
          <ul className="space-y-3">
            {isLoading && <SkeletonBlock className="h-40 opacity-20" />}
            {groups.map((g) => {
              const dates = [...new Set(g.dates)].sort();
              return (
                <li key={g.publisher} className="rounded-xl border border-white/10 bg-deep-2/80 p-4">
                  <h3 className="font-sans text-base font-semibold text-[#f3ead0]">{g.publisher}</h3>
                  <p className="mt-1 text-sm text-mint">
                    {g.rows
                      ? `${g.rows} NAV records, ${formatDate(dates[0])} to ${formatDate(dates.at(-1))}`
                      : 'Fund names and asset managers'}
                  </p>
                  <a href={g.urls[0].url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm text-brass-2 underline underline-offset-2 hover:text-[#f3ead0]">
                    {new URL(g.urls[0].url).hostname}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <p className="mt-8 text-xs text-muted">{DISCLAIMER}</p>
    </section>
  );
}

export default function HomePage() {
  const { data, isLoading } = useFunds({ limit: 50, sort: 'name', order: 'asc' });
  const funds = useMemo(() => {
    const all = data?.data ?? [];
    // Listed funds first, in trading-code order, like an exchange board.
    return [...all].sort((a, b) => (a.tradingCode ? 0 : 1) - (b.tradingCode ? 0 : 1) || String(a.tradingCode || a.name).localeCompare(String(b.tradingCode || b.name)));
  }, [data]);
  return (
    <PageShell>
      <Hero funds={funds} />
      <NavBoard funds={funds} isLoading={isLoading} />
      <HowItWorks />
      <MarketVsCost funds={funds} />
      <Largest funds={funds} />
      <Sources />
    </PageShell>
  );
}
