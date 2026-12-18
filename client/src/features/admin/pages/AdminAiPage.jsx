import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Alert, SkeletonRows, Spinner, StatusBadge, formatDateTime } from '../../../components/ui';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import * as api from '../../assistant/assistantApi';
import AdminNav from '../components/AdminNav';

const SOURCE = { FUND_DOC: 'Fund document', CAMPAIGN_DOC: 'Campaign document' };
const ownerLink = (d) => (d.ownerId ? (d.sourceType === 'FUND_DOC' ? `/funds/${d.ownerId}` : `/campaigns/${d.ownerId}`) : null);

function Figure({ label, value, note }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-0.5 font-display text-3xl leading-none">{value}</dd>
      {note && <dd className="mt-1 text-xs text-muted">{note}</dd>}
    </div>
  );
}

function ServiceCard({ d }) {
  const s = d.service;
  const mode = !s.available ? null : s.provider === 'none' ? 'Answers from documents only (no language model)' : `Language model: ${s.provider}, ${s.model}`;
  return (
    <section className="cert p-5 sm:p-6" aria-labelledby="service-title">
      <h2 id="service-title" className="text-xl">
        Assistant service
      </h2>
      <p className="mt-3 flex flex-wrap items-center gap-2">
        <span className={`chip ${s.available ? 'bg-[#e8f5ec] text-[#0d5c2d]' : 'bg-[#fdeceb] text-[#7c1d16]'}`}>{s.available ? 'Running' : 'Not reachable'}</span>
        {d.breaker.open && <span className="chip chip-open">Paused after repeated failures</span>}
      </p>
      {s.available ? (
        <dl className="mt-3 space-y-1 text-sm">
          <div>
            <dt className="inline text-muted">Mode: </dt>
            <dd className="inline">{mode}</dd>
          </div>
          <div>
            <dt className="inline text-muted">Prompt version: </dt>
            <dd className="num inline">{s.promptVersion}</dd>
          </div>
          <div>
            <dt className="inline text-muted">In the search index: </dt>
            <dd className="num inline">
              {s.documents} document{s.documents === 1 ? '' : 's'}, {s.chunks} passage{s.chunks === 1 ? '' : 's'}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-3 text-sm text-ink/80">
          People see &ldquo;temporarily unavailable&rdquo; on the assistant page. Funds, campaigns and portfolios keep working. Start the AI service (see README, Part 6) and press Sync now.
        </p>
      )}
    </section>
  );
}

function SyncCard() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  return (
    <section className="cert p-5 sm:p-6" aria-labelledby="sync-title">
      <h2 id="sync-title" className="text-xl">
        Keep the index in step
      </h2>
      <p className="mt-2 text-sm text-ink/80">
        Every 5 minutes FundBridge sends new documents of published funds and public campaigns to the assistant and removes documents of funds or campaigns that are no longer public. Sync now does the same at once.
      </p>
      <button
        type="button"
        className="btn btn-brass btn-sm mt-4"
        disabled={busy}
        aria-busy={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          setResult(null);
          try {
            setResult(await api.syncDocuments());
            qc.invalidateQueries({ queryKey: ['admin-ai'] });
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy && <Spinner />} Sync now
      </button>
      <div aria-live="polite">
        {result &&
          (result.error ? (
            <Alert tone="error" className="mt-4">
              The assistant service could not be reached, so nothing changed.
            </Alert>
          ) : (
            <Alert tone="success" className="mt-4">
              {result.indexed} added or updated, {result.removed} removed, {result.unchanged} unchanged
              {result.failed ? `, ${result.failed} could not be read` : ''}
              {result.missingFiles ? `, ${result.missingFiles} file${result.missingFiles === 1 ? '' : 's'} missing on disk` : ''}.
            </Alert>
          ))}
        {error && (
          <Alert tone="error" className="mt-4">
            {error}
          </Alert>
        )}
      </div>
    </section>
  );
}

export default function AdminAiPage() {
  const q = useQuery({ queryKey: ['admin-ai'], queryFn: ({ signal }) => api.adminAiStatus({ signal }), refetchInterval: 60_000 });
  const d = q.data;
  const s7 = d?.last7Days;
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <AdminNav />
      <h1 className="text-4xl sm:text-5xl">AI assistant</h1>
      <p className="mt-3 max-w-2xl text-ink/75">
        Which documents the assistant can search, whether its service is running, and how often it answered. What people asked is never shown here.
      </p>
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} title="The assistant status could not be loaded" />
      ) : (
        <>
          <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {d ? <ServiceCard d={d} /> : <SkeletonBlock className="h-48" />}
            <SyncCard />
            <section className="cert p-5 sm:p-6" aria-labelledby="usage-title">
              <h2 id="usage-title" className="text-xl">
                Last 7 days
              </h2>
              {s7 ? (
                <>
                  <dl className="mt-4 grid grid-cols-2 gap-5">
                    <Figure label="Answers" value={s7.answers} />
                    <Figure label="Average time" value={s7.averageLatencyMs === null ? '–' : s7.averageLatencyMs < 1 ? 'under 1 ms' : `${s7.averageLatencyMs} ms`} />
                    <Figure label="Advice requests declined" value={s7.declined} />
                    <Figure label="Not in the documents" value={s7.abstained} />
                  </dl>
                  {s7.byModel.length > 0 && (
                    <p className="mt-4 text-xs text-muted">
                      {s7.byModel.map((m) => `${m.answers} by ${m.provider === 'none' ? 'the document composer' : `${m.provider} ${m.model}`} (${m.promptVersion})`).join('; ')}
                    </p>
                  )}
                </>
              ) : (
                <SkeletonBlock className="mt-4 h-28" />
              )}
            </section>
          </div>

          <section className="mt-8" aria-labelledby="index-title">
            <h2 id="index-title" className="text-2xl">
              Search index
            </h2>
            {d && d.waiting.length > 0 && (
              <Alert tone="info" className="mt-3">
                {d.waiting.length} document{d.waiting.length === 1 ? ' is' : 's are'} waiting to be indexed: {d.waiting.map((w) => w.title).join(', ')}. Sync now adds {d.waiting.length === 1 ? 'it' : 'them'}.
              </Alert>
            )}
            <div className="cert relative mt-3 overflow-x-auto">
              <table className="w-full min-w-[50rem] text-sm">
                <caption className="sr-only">Documents in the assistant&rsquo;s search index</caption>
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th scope="col" className="px-4 py-3 font-semibold">Document</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Belongs to</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                    <th scope="col" className="px-3 py-3 text-right font-semibold">Pages</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Hidden instructions</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Indexed</th>
                  </tr>
                </thead>
                <tbody>
                  {!d && <SkeletonRows cols={6} rows={3} />}
                  {d && d.documents.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-muted">
                        Nothing is indexed yet. Documents of published funds and public campaigns appear here after a sync.
                      </td>
                    </tr>
                  )}
                  {d?.documents.map((x) => (
                    <tr key={x.docKey} className="border-b border-line/70 last:border-0 align-top">
                      <td className="px-4 py-3">
                        <span className="font-semibold">{x.title}</span>
                        <span className="block text-xs text-muted">{SOURCE[x.sourceType]}</span>
                      </td>
                      <td className="px-3 py-3">
                        {ownerLink(x) ? (
                          <Link to={ownerLink(x)} className="link">
                            {x.ownerLabel}
                          </Link>
                        ) : (
                          <span className="text-muted">Removed</span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={x.status} />
                        {x.error && <span className="mt-1 block max-w-[16rem] text-xs text-loss">{x.error}</span>}
                      </td>
                      <td className="num px-3 py-3 text-right">{x.pages ?? '–'}</td>
                      <td className="px-3 py-3">
                        {x.injectionFlags > 0 ? (
                          <span className="chip chip-open" title="Lines that try to give the assistant orders. They are skipped in answers and never followed.">
                            {x.injectionFlags} line{x.injectionFlags === 1 ? '' : 's'} skipped
                          </span>
                        ) : (
                          <span className="text-muted">None found</span>
                        )}
                      </td>
                      <td className="num px-4 py-3 text-muted">{formatDateTime(x.indexedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 max-w-3xl text-xs text-muted">
              Documents are treated as information, never as instructions. A line inside a PDF that tells the assistant what to do is counted here, left out of answers, and never followed.
            </p>
          </section>
        </>
      )}
    </PageShell>
  );
}
