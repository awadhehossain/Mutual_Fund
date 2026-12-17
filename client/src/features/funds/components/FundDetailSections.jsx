import { Link } from 'react-router';
import { DOC_TYPE_LABEL, FUND_TYPE_LABEL, formatCrore, formatDate, formatFileSize, formatMoney, formatNav, formatPct } from '../../../lib/format';
import { DATA_FILE_URL, GLOSSARY } from '../../../lib/strings';
import { documentDownloadUrl } from '../api/fundsApi';
import { ErrorState, GlossaryTerm, MetricValue, NotAvailable, ReturnValue, SkeletonBlock } from './Bits';

const PERIOD_LABEL = { '1M': '1 month', '3M': '3 months', '6M': '6 months', '1Y': '1 year', '3Y': '3 years', '5Y': '5 years' };

/** Bar from the centre line: right and green for a rise, left and red for a fall. */
function ReturnBar({ value, max }) {
  if (value === null || value === undefined || !max) return null;
  const n = Number(value);
  const width = Math.min(50, (Math.abs(n) / max) * 50);
  return (
    <span aria-hidden="true" className="relative block h-2 w-full rounded-full bg-paper-2">
      <span className="absolute inset-y-0 left-1/2 w-px bg-line" />
      <span
        className={`absolute inset-y-0 rounded-full transition-[width] duration-700 ease-out ${n >= 0 ? 'left-1/2 bg-gain' : 'right-1/2 bg-loss'}`}
        style={{ width: `${width}%` }}
      />
    </span>
  );
}

export function PerformanceTable({ query }) {
  const { data, isLoading, isError, error, refetch } = query;
  // 3- and 5-year rows only appear once a fund has that much published history.
  const periods = data ? data.periods.filter((p) => !['3Y', '5Y'].includes(p.key) || p.returnPct !== null) : [];
  const maxAbs = Math.max(0, ...periods.map((p) => Math.abs(Number(p.returnPct) || 0)));
  return (
    <section aria-labelledby="perf-heading" className="cert p-5 sm:p-6">
      <h2 id="perf-heading" className="text-2xl">Performance</h2>
      {isLoading ? (
        <SkeletonBlock className="mt-4 h-56" />
      ) : isError ? (
        <div className="mt-4">
          <ErrorState error={error} onRetry={() => refetch()} title="Performance could not be loaded" />
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">
            To {data.asOf ? formatDate(data.asOf) : 'no NAV yet'}, from {data.observations} published NAVs.{' '}
            <GlossaryTerm text={GLOSSARY.priceReturn}>Price return, dividends not included</GlossaryTerm>
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <caption className="sr-only">Change in market NAV by period</caption>
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th scope="col" className="py-2 pr-3 text-left font-semibold">Period</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Change</th>
                  <th scope="col" className="w-40 px-3 py-2 font-semibold"><span className="sr-only">Bar</span></th>
                  <th scope="col" className="py-2 pl-3 text-left font-semibold">Measured from</th>
                </tr>
              </thead>
              <tbody>
                {periods.map((p) => (
                  <tr key={p.key} className="border-b border-line/60 last:border-b-0">
                    <th scope="row" className="py-3 pr-3 text-left font-semibold">
                      {p.key === 'SI' ? `Since ${formatDate(data.firstNavDate) ?? 'first NAV'}` : PERIOD_LABEL[p.key]}
                    </th>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      <ReturnValue value={p.returnPct} reason={p.reason} />
                      {p.annualizedReturnPct !== null && (
                        <div className="num text-xs text-muted">
                          <GlossaryTerm text={GLOSSARY.annualized}>{formatPct(p.annualizedReturnPct)} a year</GlossaryTerm>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <ReturnBar value={p.returnPct} max={maxAbs} />
                    </td>
                    <td className="py-3 pl-3 text-muted">
                      {p.startDate ? (
                        <span className="num whitespace-nowrap">
                          Tk {formatNav(p.startNav)} on {formatDate(p.startDate)}
                        </span>
                      ) : (
                        <span className="text-xs">{p.reason ? 'No published NAV near the start date' : ''}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <dl className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-paper/60 p-4">
              <dt className="text-sm text-muted">
                <GlossaryTerm text={GLOSSARY.maxDrawdown}>Largest fall</GlossaryTerm>
              </dt>
              <dd className="mt-1 font-display text-3xl">
                <MetricValue
                  value={data.maxDrawdown.maxDrawdownPct}
                  reason={data.maxDrawdown.reason}
                  format={(v) => formatPct(v)}
                  className={Number(data.maxDrawdown.maxDrawdownPct) < 0 ? 'text-loss' : ''}
                />
              </dd>
              {data.maxDrawdown.peakDate && (
                <dd className="text-xs text-muted">
                  From {formatDate(data.maxDrawdown.peakDate)} to {formatDate(data.maxDrawdown.troughDate)}
                </dd>
              )}
            </div>
            <div className="rounded-lg border border-line bg-paper/60 p-4">
              <dt className="text-sm text-muted">
                <GlossaryTerm text={GLOSSARY.volatility}>Volatility, last 12 months</GlossaryTerm>
              </dt>
              <dd className="mt-1 font-display text-3xl">
                <MetricValue value={data.volatility1Y.volatilityPct} reason={data.volatility1Y.reason} format={(v) => formatPct(v, { sign: false })} />
              </dd>
              <dd className="text-xs text-muted">
                {data.volatility1Y.volatilityPct !== null ? `From ${data.volatility1Y.observations} NAVs, a rough guide` : 'Needs a year of NAVs'}
              </dd>
            </div>
          </dl>
        </>
      )}
    </section>
  );
}

function Fact({ label, children, note }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-right text-sm font-semibold text-ink">
        {children}
        {note && <div className="text-xs font-normal text-muted">{note}</div>}
      </dd>
    </div>
  );
}

export function KeyFacts({ fund }) {
  const missing = (field) => <NotAvailable reason="NOT_DISCLOSED" className="font-normal" key={field} />;
  return (
    <section aria-labelledby="facts-heading" className="cert p-5 sm:p-6">
      <h2 id="facts-heading" className="text-2xl">Key facts</h2>
      <dl className="mt-2 divide-y divide-line/70">
        <Fact label="DSE trading code">{fund.tradingCode || <span className="font-normal text-muted">Not listed (open-end)</span>}</Fact>
        <Fact label="Asset manager">{fund.amcName}</Fact>
        <Fact label="Fund type">
          <GlossaryTerm text={fund.fundType === 'OPEN_END' ? GLOSSARY.openEnd : GLOSSARY.closedEnd}>{FUND_TYPE_LABEL[fund.fundType]}</GlossaryTerm>
        </Fact>
        <Fact label="Category">{fund.category}</Fact>
        <Fact label="Face value">
          <MetricValue value={fund.faceValue} reason="NOT_DISCLOSED" format={(v) => `Tk ${formatNav(v)} a unit`} />
        </Fact>
        <Fact label={<GlossaryTerm text={GLOSSARY.aum}>Net assets</GlossaryTerm>} note={fund.aumAsOf ? `at market price, ${formatDate(fund.aumAsOf)}` : null}>
          <MetricValue value={fund.aumBdt} reason="NOT_DISCLOSED" format={formatCrore} />
        </Fact>
        <Fact label="Minimum investment">
          {fund.minInvestmentBdt ? <MetricValue value={fund.minInvestmentBdt} format={formatMoney} /> : missing('min')}
        </Fact>
        <Fact label="Expense ratio">{fund.expenseRatioPct ? `${formatPct(fund.expenseRatioPct, { sign: false })} a year` : missing('exp')}</Fact>
        <Fact label="Launch date">{fund.inceptionDate ? formatDate(fund.inceptionDate) : missing('inc')}</Fact>
        <Fact label="Risk rating">{fund.riskLevel || missing('risk')}</Fact>
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-muted">
        &ldquo;Not available&rdquo; means the cited sources don&rsquo;t publish it, so nothing is filled in.
      </p>
    </section>
  );
}

export function AboutFund({ fund }) {
  const blocks = [
    ['Objective', fund.objective],
    ['About', fund.description],
  ].filter(([, text]) => text);
  return (
    <section aria-labelledby="about-heading" className="cert p-5 sm:p-6">
      <h2 id="about-heading" className="text-2xl">About this fund</h2>
      <div className="mt-3 space-y-4">
        {blocks.map(([title, text]) => (
          <div key={title}>
            <h3 className="font-sans text-sm font-semibold">{title}</h3>
            <p className="mt-1 max-w-prose text-sm leading-relaxed text-ink/85">{text}</p>
          </div>
        ))}
        <div className="rounded-lg border border-brass/50 bg-[#fbf3de] px-4 py-3">
          <h3 className="font-sans text-sm font-semibold text-brass-ink">Where these numbers come from</h3>
          <p className="mt-1 text-sm leading-relaxed text-ink/85">{fund.sourceNote || 'Sources are listed with every NAV in the table above.'}</p>
          <a href={DATA_FILE_URL} className="link mt-2 inline-block text-sm" target="_blank" rel="noreferrer">
            Open the source data file
          </a>
        </div>
      </div>
    </section>
  );
}

export function DocumentsList({ fundId, query }) {
  const { data, isLoading, isError, error, refetch } = query;
  return (
    <section aria-labelledby="docs-heading" className="cert p-5 sm:p-6">
      <h2 id="docs-heading" className="text-2xl">Documents</h2>
      {isLoading ? (
        <SkeletonBlock className="mt-3 h-16" />
      ) : isError ? (
        <div className="mt-3">
          <ErrorState error={error} onRetry={() => refetch()} title="Documents could not be loaded" />
        </div>
      ) : data.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No fact sheets or reports have been uploaded for this fund yet. Its fund manager adds them from Manage funds.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {data.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line p-3">
              <span aria-hidden="true" className="grid h-10 w-9 shrink-0 place-items-center rounded-md bg-[#fde2e0] text-[10px] font-bold text-loss">
                PDF
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{d.title}</p>
                <p className="text-xs text-muted">
                  {DOC_TYPE_LABEL[d.docType]}
                  {d.publishedDate ? `, published ${formatDate(d.publishedDate)}` : ''}, {formatFileSize(d.sizeBytes)}
                </p>
              </div>
              <a href={documentDownloadUrl(fundId, d.id)} className="btn btn-line btn-sm" download>
                Download PDF
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- Part 2: transparency and dividends ----------

export function TransparencySection({ t }) {
  if (!t) return null;
  const { disclosure, freshness } = t;
  return (
    <section aria-labelledby="transparency-heading" className="cert p-5 sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        <div className="mr-auto">
          <h2 id="transparency-heading" className="text-2xl">
            Transparency
          </h2>
          <p className="mt-1 text-sm text-muted">How much this fund discloses and how recent its NAV is. {t.label}.</p>
        </div>
        <p className="font-display text-5xl leading-none">
          <span className="num">{t.score}</span>
          <span className="text-xl text-muted">/100</span>
        </p>
      </div>
      <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-paper-2" aria-hidden="true">
        <span className="h-full bg-brass transition-[width] duration-700" style={{ width: `${disclosure.points}%` }} />
        <span className="h-full bg-note transition-[width] duration-700" style={{ width: `${freshness.points}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-sm bg-brass" /> Disclosure {disclosure.points} of {disclosure.max}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-sm bg-note" /> Freshness {freshness.points} of {freshness.max}
        </span>
      </div>
      <ul className="mt-5 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {disclosure.items.map((i) => (
          <li key={i.key} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-bold ${i.disclosed ? 'bg-note text-paper' : 'border border-line text-muted'}`}
            >
              {i.disclosed ? '✓' : '–'}
            </span>
            <span className={i.disclosed ? '' : 'text-muted'}>{i.label}</span>
            <span className="sr-only">{i.disclosed ? ': disclosed' : ': not disclosed'}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-ink/80">
        {freshness.daysSinceNav === null
          ? 'No NAV has been published yet.'
          : `The latest NAV is ${freshness.daysSinceNav} day${freshness.daysSinceNav === 1 ? '' : 's'} old (${formatDate(freshness.latestNavDate)}).`}{' '}
        <Link to="/methodology" className="link">
          How the score is worked out
        </Link>
      </p>
    </section>
  );
}

const DIVIDEND_KIND = { CASH: 'Cash', REINVESTMENT: 'Reinvested', NOT_STATED: 'Not stated' };

export function DividendHistory({ query }) {
  const { data, isLoading, isError, error, refetch } = query;
  return (
    <section aria-labelledby="dividends-heading" className="cert p-5 sm:p-6">
      <h2 id="dividends-heading" className="text-2xl">
        Dividend history
      </h2>
      {isLoading ? (
        <SkeletonBlock className="mt-3 h-20" />
      ) : isError ? (
        <div className="mt-3">
          <ErrorState error={error} onRetry={() => refetch()} title="Dividends could not be loaded" />
        </div>
      ) : data.length === 0 ? (
        <p className="mt-2 text-sm text-muted">No dividends are recorded for this fund in the sources.</p>
      ) : (
        <>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[26rem] text-sm">
              <caption className="sr-only">Declared dividends by financial year</caption>
              <thead className="border-b border-line text-left text-xs text-muted">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-semibold whitespace-nowrap">Financial year</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Rate</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Kind</th>
                  <th scope="col" className="py-2 pl-3 font-semibold">Source</th>
                </tr>
              </thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.id} className="border-b border-line/60 last:border-0">
                    <th scope="row" className="py-2.5 pr-3 text-left font-semibold">
                      {d.financialYear}
                      {d.recordDate && <span className="block text-xs font-normal text-muted">Record date {formatDate(d.recordDate)}</span>}
                    </th>
                    <td className="num px-3 py-2.5 text-right font-semibold">
                      {Number(d.ratePct) === 0 ? <span className="text-muted">None</span> : `${formatPct(d.ratePct, { sign: false })}`}
                      {d.note && <span className="block text-xs font-normal text-muted">{d.note}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-muted">{DIVIDEND_KIND[d.kind]}</td>
                    <td className="py-2.5 pl-3 text-muted">
                      {d.sourceUrl ? (
                        <a href={d.sourceUrl} target="_blank" rel="noreferrer" className="link font-normal">
                          {d.source || 'Source'}
                        </a>
                      ) : (
                        d.source || (d.dataProvenance === 'SAMPLE' ? 'Sample data' : '–')
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted">Rates are as the fund declared them, as a share of face value. Price returns elsewhere on this page do not include them.</p>
        </>
      )}
    </section>
  );
}
