import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell, Segmented } from '../../../components/Motion';
import { Alert, Spinner, StatusBadge, formatDateTime } from '../../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import FundForm, { toFundBody } from '../components/FundForm';
import { DividendsTab, DocumentsTab, NavTab } from '../components/ManageTabs';
import * as api from '../manageApi';
import { reviewState } from './ManageFundsPage';

function Breadcrumb({ name }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-sm">
      <Link to="/manage" className="link">
        Manage funds
      </Link>
      <span aria-hidden="true" className="text-muted">/</span>
      <span className="truncate text-muted" aria-current="page">{name}</span>
    </nav>
  );
}

export function NewFundPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return (
    <PageShell className="wrap max-w-4xl pb-28 pt-6 sm:pt-8">
      <Breadcrumb name="New fund" />
      <h1 className="text-4xl">New fund</h1>
      <p className="mt-2 text-ink/75">It starts as a draft that only you and administrators can see. Add NAVs next, then send it for review.</p>
      <div className="cert mt-8 p-6 sm:p-8">
        <FundForm
          saveLabel="Create draft"
          onSave={async (form) => {
            const created = await api.createFund(toFundBody(form));
            qc.invalidateQueries({ queryKey: ['manage-funds'] });
            navigate(`/manage/funds/${created.id}?tab=nav`, { replace: true });
          }}
        />
      </div>
    </PageShell>
  );
}

export default function ManageFundPage() {
  const { id } = useParams();
  const fundId = Number(id);
  const { hasRole } = useAuth();
  const admin = hasRole('ADMIN');
  const qc = useQueryClient();
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('tab') || 'details');
  const [message, setMessage] = useState(null);
  const fund = useQuery({ queryKey: ['manage-fund', fundId], queryFn: () => api.getFundForManage(fundId) });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['manage-fund', fundId] });
    qc.invalidateQueries({ queryKey: ['manage-funds'] });
    qc.invalidateQueries({ queryKey: ['fund', fundId] });
    qc.invalidateQueries({ queryKey: ['funds'] });
  };
  const act = (fn, text) => ({
    mutationFn: fn,
    onSuccess: () => {
      refresh();
      setMessage({ tone: 'success', text });
    },
    onError: (err) => setMessage({ tone: 'error', text: err.message }),
  });
  const submit = useMutation(act(() => api.submitForReview(fundId), 'Sent for review. An administrator will publish it or send it back with a note.'));
  const publish = useMutation(act(() => api.setFundStatus(fundId, 'PUBLISHED'), 'Published. The fund is now on the public fund list.'));
  const archive = useMutation(act(() => api.setFundStatus(fundId, 'ARCHIVED'), 'Archived. It is hidden from the public; its data is kept.'));
  const restore = useMutation(act(() => api.setFundStatus(fundId, 'DRAFT'), 'Moved back to drafts.'));

  if (fund.isLoading) {
    return (
      <PageShell className="wrap pb-28 pt-8">
        <SkeletonBlock className="h-96" />
      </PageShell>
    );
  }
  if (fund.isError) {
    return (
      <PageShell className="wrap max-w-xl pb-28 pt-12">
        <ErrorState error={fund.error} onRetry={() => fund.refetch()} title={fund.error.status === 403 ? 'This fund belongs to another AMC' : 'This fund could not be loaded'} />
      </PageShell>
    );
  }
  const f = fund.data;
  const state = reviewState(f);
  const busy = submit.isPending || publish.isPending || archive.isPending || restore.isPending;

  return (
    <PageShell className="wrap pb-28 pt-6 sm:pt-8">
      <Breadcrumb name={f.name} />
      <header className="flex flex-wrap items-start gap-4">
        <div className="mr-auto min-w-0">
          <h1 className="text-3xl sm:text-4xl">{f.name}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            <StatusBadge status={f.status} />
            {state && <StatusBadge status={state} />}
            {f.dataProvenance === 'SAMPLE' && <span className="chip chip-open">Sample data</span>}
            <span>{f.amcName}</span>
            {f.reviewRequestedAt && <span>sent {formatDateTime(f.reviewRequestedAt)}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/funds/${f.id}`} className="btn btn-line btn-sm">
            {f.status === 'PUBLISHED' ? 'View public page' : 'Preview'}
          </Link>
          {f.status === 'DRAFT' && !f.reviewRequestedAt && !admin && (
            <button type="button" className="btn btn-brass btn-sm" disabled={busy} onClick={() => submit.mutate()}>
              {submit.isPending && <Spinner />} Send fund for review
            </button>
          )}
          {f.status === 'DRAFT' && admin && (
            <button type="button" className="btn btn-brass btn-sm" disabled={busy} onClick={() => publish.mutate()}>
              {publish.isPending && <Spinner />} Publish
            </button>
          )}
          {f.status === 'PUBLISHED' && (
            <button type="button" className="btn btn-line btn-sm" disabled={busy} onClick={() => window.confirm('Archive this fund? It disappears from the public list; nothing is deleted.') && archive.mutate()}>
              Archive
            </button>
          )}
          {f.status === 'ARCHIVED' && (
            <button type="button" className="btn btn-line btn-sm" disabled={busy} onClick={() => restore.mutate()}>
              Move back to drafts
            </button>
          )}
        </div>
      </header>

      <div className="mt-5 space-y-3">
        {message && <Alert tone={message.tone}>{message.text}</Alert>}
        {state === 'RETURNED' && (
          <Alert tone="info">
            <strong>Sent back by an administrator:</strong> {f.reviewNote} Make the changes, then press “Send fund for review” again.
          </Alert>
        )}
      </div>

      <div className="mt-6">
        <Segmented
          ariaLabel="Section"
          layoutId="manage-tab"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'details', label: 'Details' },
            { value: 'nav', label: 'NAV' },
            { value: 'documents', label: 'Documents' },
            { value: 'dividends', label: 'Dividends' },
          ]}
        />
      </div>

      <div className="mt-6">
        {tab === 'details' && (
          <div className="cert p-6 sm:p-8">
            <FundForm
              fund={f}
              onSave={async (form) => {
                await api.updateFund(fundId, toFundBody(form));
                refresh();
              }}
            />
          </div>
        )}
        {tab === 'nav' && <NavTab fund={f} />}
        {tab === 'documents' && <DocumentsTab fund={f} />}
        {tab === 'dividends' && <DividendsTab fund={f} />}
      </div>
    </PageShell>
  );
}
