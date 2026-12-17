import { useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Alert, Dialog, SelectInput, Spinner, StatusBadge, SubmitButton, TextArea, formatDateTime } from '../../../components/ui';
import { formatFileSize } from '../../../lib/format';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import AdminNav from '../../admin/components/AdminNav';
import { CATEGORY_TEXT } from './ComplaintsPage';
import * as api from '../servicesApi';

const EVENT_TEXT = {
  SUBMITTED: 'Complaint filed',
  ASSIGNED: 'Taken by FundBridge',
  RESOLVED: 'Resolved',
  REOPENED: 'Reopened',
  WITHDRAWN: 'Withdrawn',
  ATTACHMENT: 'Evidence added',
};

function Timeline({ c }) {
  return (
    <ol className="space-y-4">
      {c.history.map((e) =>
        e.kind === 'COMMENT' ? (
          <li key={e.id} className={`flex ${e.by === 'ADMIN' ? 'justify-start' : 'justify-end'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${e.by === 'ADMIN' ? 'rounded-bl-sm bg-deep text-[#f3ead0]' : 'rounded-br-sm border border-line bg-white/80'}`}>
              <p className={`text-xs ${e.by === 'ADMIN' ? 'text-mint' : 'text-muted'}`}>
                {e.by === 'ADMIN' ? `${e.actorName}, FundBridge` : e.actorName}, {formatDateTime(e.at)}
              </p>
              <p className="mt-1 whitespace-pre-wrap">{e.body}</p>
            </div>
          </li>
        ) : (
          <li key={e.id} className="flex items-start gap-3 text-sm">
            <span aria-hidden="true" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-note" />
            <span>
              <span className="font-semibold">{EVENT_TEXT[e.kind]}</span>
              <span className="text-muted">
                {' '}
                {formatDateTime(e.at)}
                {e.actorName ? `, ${e.actorName}` : ''}
              </span>
              {e.body && e.kind !== 'ASSIGNED' && <span className="mt-1 block whitespace-pre-wrap text-ink/85">{e.kind === 'ATTACHMENT' ? e.body : `“${e.body}”`}</span>}
              {e.kind === 'ASSIGNED' && e.body && <span className="block text-ink/80">{e.body}</span>}
            </span>
          </li>
        ),
      )}
    </ol>
  );
}

function TextDialog({ open, title, label, hint, action, onClose, onSubmit, min = 5 }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!open) return null;
  return (
    <Dialog open onClose={() => !busy && onClose()} title={title}>
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await onSubmit(text.trim());
            onClose();
          } catch (err) {
            setError(err.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <TextArea label={label} hint={hint} rows={4} value={text} onChange={(e) => setText(e.target.value)} />
        {error && (
          <Alert tone="error" className="mt-3">
            {error}
          </Alert>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={onClose} disabled={busy}>
            Go back
          </button>
          <button type="submit" className="btn btn-brass" disabled={busy || text.trim().length < min} aria-busy={busy}>
            {busy && <Spinner />} {action}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function AdminActions({ c, onChange }) {
  const people = useQuery({ queryKey: ['complaint-assignees'], queryFn: ({ signal }) => api.complaintAssignees({ signal }), staleTime: 300_000 });
  const [who, setWho] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [resolving, setResolving] = useState(false);
  if (!c.can.assign && !c.can.resolve) return null;
  return (
    <section className="cert p-5">
      <h2 className="text-xl">Handle this complaint</h2>
      <p className="mt-1 text-sm text-muted">Filed by {c.userName} ({c.userEmail}).</p>
      {c.can.assign && (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <SelectInput
              label={c.assigneeName ? `Assigned to ${c.assigneeName}` : 'Not assigned yet'}
              options={[['', 'Me'], ...(people.data || []).map((p) => [String(p.id), p.fullName])]}
              value={who}
              onChange={(e) => setWho(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-line"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await api.assignComplaint(c.id, who ? Number(who) : undefined);
                onChange();
              } catch (err) {
                setError(err.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner />} {c.assigneeName ? 'Reassign' : 'Take it'}
          </button>
        </div>
      )}
      {c.can.resolve && (
        <button type="button" className="btn btn-brass mt-4" onClick={() => setResolving(true)}>
          Resolve
        </button>
      )}
      {error && (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      )}
      <TextDialog
        open={resolving}
        title="Resolve this complaint"
        label="Resolution"
        hint="What was found and what was done. The person who filed it reads this."
        action="Resolve"
        onClose={() => setResolving(false)}
        onSubmit={async (text) => {
          await api.resolveComplaint(c.id, text);
          onChange();
        }}
      />
    </section>
  );
}

export default function ComplaintDetailPage({ admin = false }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['complaint', id], queryFn: ({ signal }) => api.getComplaint(id, { signal }) });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get('fileError'));
  const [dialog, setDialog] = useState(null);
  const fileInput = useRef(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['complaint', id] });
    qc.invalidateQueries({ queryKey: ['complaints'] });
    qc.invalidateQueries({ queryKey: ['admin-complaints'] });
  };
  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      refresh();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const back = admin ? '/admin/complaints' : '/complaints';
  if (q.isLoading) {
    return (
      <PageShell className="wrap max-w-4xl pb-24 pt-10">
        <SkeletonBlock className="h-96" />
      </PageShell>
    );
  }
  if (q.isError) {
    return (
      <PageShell className="wrap max-w-xl pb-24 pt-10">
        <ErrorState error={q.error} title={q.error.status === 404 ? 'Complaint not found' : 'The complaint could not be loaded'} />
        <Link to={back} className="link mt-4 inline-block">
          Back to complaints
        </Link>
      </PageShell>
    );
  }
  const c = q.data;
  return (
    <PageShell className="wrap max-w-4xl pb-28 pt-8 sm:pt-12">
      {admin && <AdminNav />}
      <Link to={back} className="link text-sm">
        {admin ? 'All complaints' : 'Your complaints'}
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-3xl sm:text-4xl">{c.subject}</h1>
        <StatusBadge status={c.status} />
      </div>
      <p className="num mt-1 text-sm text-muted">
        {c.reference}, {CATEGORY_TEXT[c.category]}, filed {formatDateTime(c.createdAt)}
        {c.assigneeName ? `. Handled by ${c.assigneeName}` : ''}
      </p>
      {c.status === 'RESOLVED' && c.resolution && (
        <Alert tone="success" className="mt-5">
          <strong>Resolution{c.resolverName ? ` from ${c.resolverName}` : ''}:</strong> {c.resolution}
        </Alert>
      )}
      {error && (
        <Alert tone="error" className="mt-4">
          {error}
        </Alert>
      )}

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          <section className="cert p-5 sm:p-6">
            <h2 className="text-xl">What happened</h2>
            <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink/85">{c.description}</p>
            {c.relatedLink && (
              <p className="mt-3 text-sm">
                About:{' '}
                <Link to={c.relatedLink} className="link">
                  {c.relatedLink}
                </Link>
              </p>
            )}
          </section>
          <section className="cert p-5 sm:p-6" aria-labelledby="history">
            <h2 id="history" className="text-xl">
              History
            </h2>
            <div className="mt-4">
              <Timeline c={c} />
            </div>
            {c.can.comment ? (
              <form
                className="mt-6 border-t border-line pt-5"
                noValidate
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (await run(() => api.commentComplaint(c.id, text))) setText('');
                }}
              >
                <TextArea label={c.viewer === 'ADMIN' ? 'Reply to the person who filed it' : 'Add a message'} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
                <SubmitButton busy={busy} className="btn btn-line mt-3">
                  Send
                </SubmitButton>
              </form>
            ) : (
              <p className="mt-6 border-t border-line pt-4 text-sm text-muted">This complaint is closed for messages.</p>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          {c.viewer === 'ADMIN' && <AdminActions c={c} onChange={refresh} />}
          <section className="cert p-5">
            <h2 className="text-xl">Evidence</h2>
            {c.attachments.length === 0 ? (
              <p className="mt-2 text-sm text-muted">No files.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {c.attachments.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 text-sm">
                    <span className="min-w-0 flex-1 truncate">{a.originalFileName}</span>
                    <span className="text-xs text-muted">{formatFileSize(a.sizeBytes)}</span>
                    <button type="button" className="text-xs font-semibold text-note hover:underline" onClick={() => api.downloadEvidence(a).catch((err) => setError(err.message))}>
                      Download<span className="sr-only"> {a.originalFileName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {c.can.attach && (
              <div className="mt-4">
                <label htmlFor="evidence-file" className="text-sm font-semibold">
                  Add a file
                </label>
                <input
                  id="evidence-file"
                  ref={fileInput}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
                  className="field mt-1.5"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) await run(() => api.attachEvidence(c.id, f));
                    if (fileInput.current) fileInput.current.value = '';
                  }}
                />
                <p className="mt-1 text-xs text-muted">PDF, PNG or JPEG, up to 5 MB. At most 3 files.</p>
              </div>
            )}
          </section>
          {(c.can.withdraw || c.can.reopen) && (
            <section className="cert p-5">
              {c.can.reopen && (
                <>
                  <p className="text-sm text-ink/80">Not fixed? You can reopen it within 14 days of the resolution.</p>
                  <button type="button" className="btn btn-line mt-3" onClick={() => setDialog('reopen')}>
                    Reopen complaint
                  </button>
                </>
              )}
              {c.can.withdraw && (
                <button type="button" className="text-sm font-semibold text-loss hover:underline" onClick={() => setDialog('withdraw')}>
                  Withdraw this complaint
                </button>
              )}
            </section>
          )}
        </aside>
      </div>

      <TextDialog
        open={dialog === 'reopen'}
        title="Reopen this complaint"
        label="What is still wrong?"
        action="Reopen"
        onClose={() => setDialog(null)}
        onSubmit={async (t) => {
          await api.reopenComplaint(c.id, t);
          refresh();
        }}
      />
      <Dialog open={dialog === 'withdraw'} onClose={() => !busy && setDialog(null)} title="Withdraw this complaint?">
        <p className="text-ink/85">FundBridge will stop working on it. You can file a new complaint later.</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={() => setDialog(null)} disabled={busy}>
            Keep it
          </button>
          <button
            type="button"
            className="btn btn-brass"
            disabled={busy}
            onClick={async () => {
              await run(() => api.withdrawComplaint(c.id));
              setDialog(null);
            }}
          >
            {busy && <Spinner />} Withdraw
          </button>
        </div>
      </Dialog>
    </PageShell>
  );
}
