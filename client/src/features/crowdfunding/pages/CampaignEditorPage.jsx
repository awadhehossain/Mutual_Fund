import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Alert, Dialog, SelectInput, Spinner, StatusBadge, SubmitButton, TextArea, TextInput, formatDateTime } from '../../../components/ui';
import { apiDownload } from '../../../lib/apiClient';
import { formatFileSize } from '../../../lib/format';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import { CATEGORY_OPTIONS, DOC_TYPE_LABEL, DOC_TYPE_OPTIONS, ProgressStrip, tk } from '../components/CampaignBits';
import * as api from '../campaignApi';

const FIELDS = ['title', 'categoryCode', 'summary', 'description', 'useOfFunds', 'returnModel', 'riskDisclosure', 'district', 'targetAmountBdt', 'startDate', 'endDate'];
const EMPTY = Object.fromEntries(FIELDS.map((k) => [k, '']));
const fromCampaign = (c) => Object.fromEntries(FIELDS.map((k) => [k, c[k] === null || c[k] === undefined ? '' : String(k === 'targetAmountBdt' ? Number(c[k]) : c[k])]));

// Mirrors the server's checklist, so the organizer sees what is missing before pressing submit.
const CHECKS = [
  ['title', 'Title'],
  ['categoryCode', 'Category'],
  ['summary', 'One-line summary'],
  ['description', 'Project description'],
  ['useOfFunds', 'How the money would be used'],
  ['riskDisclosure', 'Risks for investors'],
  ['district', 'District'],
  ['targetAmountBdt', 'Funding target'],
  ['startDate', 'Start date'],
  ['endDate', 'Deadline'],
];

function CampaignForm({ initial, onSaved, campaignId }) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setForm(initial), [initial]);
  const bind = (k) => ({ value: form[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })), error: errors[k] });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErrors({});
    try {
      const body = { ...form, targetAmountBdt: form.targetAmountBdt.replace(/,/g, '') };
      const saved = campaignId ? await api.updateCampaign(campaignId, body) : await api.createCampaign(body);
      setMsg({ tone: 'success', text: campaignId ? 'Changes saved.' : 'Draft created.' });
      onSaved(saved);
    } catch (err) {
      setErrors(err.fieldMap?.() || {});
      setMsg({ tone: 'error', text: err.fields?.length ? 'Some fields need attention.' : err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="cert p-6" onSubmit={save} noValidate>
      <h2 className="text-2xl">Campaign details</h2>
      <p className="mt-1 text-sm text-muted">Write for an investor who has never heard of the project. Save as often as you like.</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <TextInput label="Title" placeholder="Rooftop solar for a school" {...bind('title')} />
        </div>
        <SelectInput label="Category" options={[['', 'Choose a category'], ...CATEGORY_OPTIONS]} {...bind('categoryCode')} />
        <TextInput label="District" placeholder="Narayanganj" {...bind('district')} />
        <div className="sm:col-span-2">
          <TextArea label="One-line summary" hint="20 to 300 characters. Shown on the campaign card." rows={2} {...bind('summary')} />
        </div>
        <div className="sm:col-span-2">
          <TextArea label="About the project" hint="What it is, who runs it and why it needs funding. At least 50 characters." rows={6} {...bind('description')} />
        </div>
        <div className="sm:col-span-2">
          <TextArea label="How the money would be used" rows={3} {...bind('useOfFunds')} />
        </div>
        <div className="sm:col-span-2">
          <TextArea label="Return model" optional hint="How contributors would be repaid or share in results. FundBridge does not promise returns." rows={3} {...bind('returnModel')} />
        </div>
        <div className="sm:col-span-2">
          <TextArea label="Risks for investors" hint="What could go wrong, and what investors could lose." rows={4} {...bind('riskDisclosure')} />
        </div>
        <TextInput label="Funding target (Tk)" inputMode="decimal" placeholder="500000" hint="Tk 10,000 or more" {...bind('targetAmountBdt')} />
        <div className="grid grid-cols-2 gap-3">
          <TextInput label="Start date" type="date" {...bind('startDate')} />
          <TextInput label="Deadline" type="date" {...bind('endDate')} />
        </div>
      </div>
      {msg && (
        <Alert tone={msg.tone} className="mt-4">
          {msg.text}
        </Alert>
      )}
      <SubmitButton busy={busy} className="btn btn-brass mt-5">
        {campaignId ? 'Save changes' : 'Create draft'}
      </SubmitButton>
    </form>
  );
}

function DocumentsPanel({ c, onChange }) {
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState('PROPOSAL');
  const [file, setFile] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);
  const upload = async (e) => {
    e.preventDefault();
    if (!file) return setMsg({ tone: 'error', text: 'Choose a PDF file.' });
    if (title.trim().length < 3) return setMsg({ tone: 'error', text: 'Give the document a title (3 characters or more).' });
    setBusy(true);
    setMsg(null);
    try {
      await api.uploadCampaignDocument(c.id, { file, title: title.trim(), docType });
      setTitle('');
      setFile(null);
      if (input.current) input.current.value = '';
      setMsg({ tone: 'success', text: 'Document uploaded.' });
      onChange();
    } catch (err) {
      setMsg({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
    return undefined;
  };
  const remove = async (d) => {
    try {
      await api.deleteCampaignDocument(c.id, d.id);
      onChange();
    } catch (err) {
      setMsg({ tone: 'error', text: err.message });
    }
  };
  return (
    <section className="cert p-6">
      <h2 className="text-2xl">Documents</h2>
      <p className="mt-1 text-sm text-muted">PDF only, up to 10 MB. Attach at least the project proposal. Documents are public once the campaign is approved.</p>
      <ul className="mt-4 space-y-2">
        {c.documents.length === 0 && <li className="text-sm text-muted">No documents yet.</li>}
        {c.documents.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white/50 p-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{d.title}</span>
              <span className="block text-xs text-muted">
                {DOC_TYPE_LABEL[d.docType]}, {formatFileSize(d.sizeBytes)}
              </span>
            </span>
            <button type="button" className="text-xs font-semibold text-note hover:underline" onClick={() => apiDownload(d.downloadUrl.replace(/^\/api/, ''), undefined, d.originalFileName)}>
              Download
            </button>
            {c.editable && (
              <button type="button" className="text-xs font-semibold text-loss hover:underline" onClick={() => remove(d)}>
                Delete<span className="sr-only"> {d.title}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {c.editable && (
        <form className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-2" onSubmit={upload} noValidate>
          <TextInput label="Document title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Project proposal" />
          <SelectInput label="Type" options={DOC_TYPE_OPTIONS} value={docType} onChange={(e) => setDocType(e.target.value)} />
          <div className="sm:col-span-2">
            <label htmlFor="campaign-doc-file" className="text-sm font-semibold">
              PDF file
            </label>
            <input id="campaign-doc-file" ref={input} type="file" accept="application/pdf,.pdf" className="field mt-1.5" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          {msg && (
            <Alert tone={msg.tone} className="sm:col-span-2">
              {msg.text}
            </Alert>
          )}
          <div className="sm:col-span-2">
            <SubmitButton busy={busy} className="btn btn-line">
              Upload document
            </SubmitButton>
          </div>
        </form>
      )}
      {!c.editable && msg && (
        <Alert tone={msg.tone} className="mt-4">
          {msg.text}
        </Alert>
      )}
    </section>
  );
}

function SubmitPanel({ c, profileMissing, onMoved }) {
  const [problems, setProblems] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const moves = (c.allowedMoves || []).map((m) => m.to);
  const missing = CHECKS.filter(([k]) => c[k] === null || c[k] === '' || c[k] === undefined);
  const noDocs = c.documents.length === 0;
  const ready = missing.length === 0 && !noDocs && !profileMissing;

  const move = async (to) => {
    setBusy(true);
    setError(null);
    setProblems(null);
    try {
      await api.moveCampaign(c.id, to);
      setCancelOpen(false);
      onMoved();
    } catch (err) {
      if (err.fields?.length) setProblems(err.fields);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!moves.length) return null;
  return (
    <section className="cert p-6">
      {moves.includes('SUBMITTED') && (
        <>
          <h2 className="text-2xl">{c.status === 'CHANGES_REQUESTED' ? 'Resubmit for review' : 'Submit for review'}</h2>
          <ul className="mt-3 space-y-1.5 text-sm">
            {[...CHECKS.map(([k, label]) => [label, !missing.some(([m]) => m === k)]), ['At least one PDF document', !noDocs], ['Organizer profile', !profileMissing]].map(([label, ok]) => (
              <li key={label} className={`flex items-center gap-2 ${ok ? 'text-gain' : 'text-muted'}`}>
                <span aria-hidden="true" className={`grid h-4 w-4 place-items-center rounded-full border text-[10px] ${ok ? 'border-gain bg-gain text-paper' : 'border-line'}`}>
                  {ok ? '✓' : ''}
                </span>
                {label}
                <span className="sr-only">{ok ? '(done)' : '(missing)'}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted">After you submit, the details are locked until the review is finished.</p>
          <button type="button" className="btn btn-brass mt-4" disabled={busy || !ready} onClick={() => move('SUBMITTED')} aria-busy={busy}>
            {busy && <Spinner />} {c.status === 'CHANGES_REQUESTED' ? 'Resubmit for review' : 'Submit for review'}
          </button>
        </>
      )}
      {error && (
        <Alert tone="error" className="mt-4">
          {error}
          {problems && (
            <ul className="mt-1 list-disc pl-5">
              {problems.map((p) => (
                <li key={p.field + p.message}>{p.message}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}
      {moves.includes('CANCELLED') && (
        <div className={moves.includes('SUBMITTED') ? 'mt-6 border-t border-line pt-5' : ''}>
          <button type="button" className="text-sm font-semibold text-loss hover:underline" onClick={() => setCancelOpen(true)}>
            Cancel this campaign
          </button>
        </div>
      )}
      <Dialog open={cancelOpen} onClose={() => !busy && setCancelOpen(false)} title="Cancel this campaign?">
        <p className="text-ink/85">
          <strong>{c.title}</strong> will be cancelled. This cannot be undone; you would need to start a new campaign.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={() => setCancelOpen(false)} disabled={busy}>
            Keep it
          </button>
          <button type="button" className="btn btn-brass" onClick={() => move('CANCELLED')} disabled={busy}>
            {busy && <Spinner />} Cancel campaign
          </button>
        </div>
      </Dialog>
    </section>
  );
}

function AfterApproval({ c, onChange }) {
  const [u, setU] = useState({ title: '', body: '' });
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const canUpdate = ['APPROVED', 'OPEN', 'FUNDED', 'UNSUCCESSFUL', 'COMPLETED'].includes(c.status);
  if (!canUpdate) return null;
  const run = async (fn, okText) => {
    setBusy(true);
    setMsg(null);
    setErrors({});
    try {
      await fn();
      setMsg({ tone: 'success', text: okText });
      onChange();
      return true;
    } catch (err) {
      setErrors(err.fieldMap?.() || {});
      setMsg({ tone: 'error', text: err.message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const s = c.contributionSummary;
  return (
    <section className="cert p-6">
      <h2 className="text-2xl">Progress and updates</h2>
      <div className="mt-4">
        <ProgressStrip pct={c.progressPct} />
        <p className="num mt-2 text-sm">
          {tk(c.raisedBdt)} of {tk(c.targetAmountBdt)} from {s?.contributors ?? 0} contributor{s?.contributors === 1 ? '' : 's'} ({s?.contributions ?? 0} contributions).
          <span className="text-muted"> Totals only: who contributed is not shown to organizers.</span>
        </p>
      </div>

      <form
        className="mt-6 grid gap-3 border-t border-line pt-5"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(() => api.postCampaignUpdate(c.id, u), 'Update posted.')) setU({ title: '', body: '' });
        }}
      >
        <h3 className="text-lg">Post an update</h3>
        <TextInput label="Title" value={u.title} error={errors.title} onChange={(e) => setU((x) => ({ ...x, title: e.target.value }))} />
        <TextArea label="What happened" value={u.body} error={errors.body} rows={3} onChange={(e) => setU((x) => ({ ...x, body: e.target.value }))} />
        <div>
          <SubmitButton busy={busy} className="btn btn-line">
            Post update
          </SubmitButton>
        </div>
      </form>

      {c.status === 'FUNDED' && (
        <div className="mt-6 border-t border-line pt-5">
          <h3 className="text-lg">Final milestone</h3>
          {c.finalMilestoneAt ? (
            <p className="mt-1 text-sm">
              Marked on {formatDateTime(c.finalMilestoneAt)}: &ldquo;{c.finalMilestoneNote}&rdquo;. An administrator will now mark the campaign completed.
            </p>
          ) : (
            <form
              className="mt-2 grid gap-3"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                run(() => api.markFinalMilestone(c.id, note), 'Final milestone marked.');
              }}
            >
              <TextArea label="What was delivered" hint="An administrator reads this before marking the campaign completed." value={note} error={errors.note} rows={2} onChange={(e) => setNote(e.target.value)} />
              <div>
                <SubmitButton busy={busy} className="btn btn-brass">
                  Mark final milestone
                </SubmitButton>
              </div>
            </form>
          )}
        </div>
      )}
      {msg && (
        <Alert tone={msg.tone} className="mt-4">
          {msg.text}
        </Alert>
      )}
    </section>
  );
}

export function NewCampaignPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return (
    <PageShell className="wrap max-w-4xl pb-28 pt-8 sm:pt-12">
      <Link to="/organizer" className="link text-sm">
        My campaigns
      </Link>
      <h1 className="mt-2 text-4xl sm:text-5xl">New campaign</h1>
      <p className="mt-3 max-w-2xl text-ink/75">Start with a title; everything else can be filled in later. The campaign stays a private draft until you submit it.</p>
      <div className="mt-8">
        <CampaignForm
          initial={EMPTY}
          onSaved={(c) => {
            qc.invalidateQueries({ queryKey: ['my-campaigns'] });
            navigate(`/organizer/campaigns/${c.id}`, { replace: true });
          }}
        />
      </div>
    </PageShell>
  );
}

export default function CampaignEditorPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['campaign', id], queryFn: ({ signal }) => api.getCampaign(id, { signal }) });
  const profile = useQuery({ queryKey: ['organizer-profile'], queryFn: ({ signal }) => api.getOrganizerProfile({ signal }) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['campaign', id] });
    qc.invalidateQueries({ queryKey: ['my-campaigns'] });
  };
  const c = q.data;
  const [initial, setInitial] = useState(EMPTY);
  useEffect(() => {
    if (c) setInitial(fromCampaign(c));
  }, [c]);

  if (q.isLoading) {
    return (
      <PageShell className="wrap max-w-4xl pb-24 pt-10">
        <SkeletonBlock className="h-96" />
      </PageShell>
    );
  }
  if (q.isError || c.viewer !== 'OWNER') {
    return (
      <PageShell className="wrap max-w-xl pb-24 pt-10">
        <ErrorState error={q.error || { message: 'Only the organizer who created this campaign can manage it.' }} title="This campaign cannot be managed here" />
        <Link to="/organizer" className="link mt-4 inline-block">
          My campaigns
        </Link>
      </PageShell>
    );
  }
  const visible = ['APPROVED', 'OPEN', 'SUSPENDED', 'FUNDED', 'UNSUCCESSFUL', 'COMPLETED'].includes(c.status);
  return (
    <PageShell className="wrap max-w-4xl pb-28 pt-8 sm:pt-12">
      <Link to="/organizer" className="link text-sm">
        My campaigns
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-3xl sm:text-4xl">{c.title}</h1>
        <StatusBadge status={c.status} />
        {visible && (
          <Link to={`/campaigns/${c.id}`} className="btn btn-line btn-sm">
            Public page
          </Link>
        )}
      </div>
      {c.reviewComment && ['CHANGES_REQUESTED', 'REJECTED', 'SUSPENDED', 'CANCELLED'].includes(c.status) && (
        <Alert tone="error" className="mt-4">
          <strong>Reviewer&rsquo;s note:</strong> {c.reviewComment}
        </Alert>
      )}
      {!c.editable && (
        <Alert tone="info" className="mt-4">
          {c.status === 'SUBMITTED' || c.status === 'UNDER_REVIEW'
            ? 'An administrator is reviewing this campaign. Details are locked until the review is finished.'
            : 'Details can no longer be changed. You can still post updates once the campaign is approved.'}
        </Alert>
      )}
      <div className="mt-8 grid gap-6">
        <SubmitPanel c={c} profileMissing={profile.data === null} onMoved={refresh} />
        <AfterApproval c={c} onChange={refresh} />
        {c.editable && (
          <CampaignForm
            initial={initial}
            campaignId={c.id}
            onSaved={(saved) => {
              qc.setQueryData(['campaign', id], saved);
              qc.invalidateQueries({ queryKey: ['my-campaigns'] });
            }}
          />
        )}
        <DocumentsPanel c={c} onChange={refresh} />
        {profile.data === null && (
          <Alert tone="info">
            Your organizer profile is empty. <Link to="/organizer" className="font-semibold underline">Add your organization name</Link> before submitting.
          </Alert>
        )}
      </div>
    </PageShell>
  );
}
