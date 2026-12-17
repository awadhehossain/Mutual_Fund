import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Alert, SkeletonRows, StatusBadge, SubmitButton, TextArea, TextInput, formatDateTime } from '../../../components/ui';
import { ErrorState } from '../../funds/components/Bits';
import { CATEGORY_LABEL, tk } from '../components/CampaignBits';
import * as api from '../campaignApi';

const NEXT_STEP = {
  DRAFT: 'Finish the details and submit',
  SUBMITTED: 'Waiting for an administrator',
  UNDER_REVIEW: 'Being reviewed',
  CHANGES_REQUESTED: 'Make the requested changes and resubmit',
  APPROVED: 'Opens on its start date',
  OPEN: 'Taking contributions',
  FUNDED: 'Post updates; mark the final milestone when done',
  UNSUCCESSFUL: 'Closed below target',
  COMPLETED: 'Done',
  SUSPENDED: 'Paused by an administrator',
  REJECTED: 'Not approved',
  CANCELLED: 'Cancelled',
};

/** The organization name shown on every campaign. Needed before the first submission. */
export function OrganizerProfileForm() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['organizer-profile'], queryFn: ({ signal }) => api.getOrganizerProfile({ signal }) });
  const [form, setForm] = useState({ organizationName: '', about: '', website: '', district: '' });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setForm({ organizationName: q.data.organizationName || '', about: q.data.about || '', website: q.data.website || '', district: q.data.district || '' });
  }, [q.data]);
  const bind = (k) => ({ value: form[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })), error: errors[k] });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErrors({});
    try {
      await api.saveOrganizerProfile(form);
      setMsg({ tone: 'success', text: 'Profile saved.' });
      qc.invalidateQueries({ queryKey: ['organizer-profile'] });
    } catch (err) {
      setErrors(err.fieldMap?.() || {});
      setMsg({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="cert p-6" onSubmit={save} noValidate>
      <h2 className="text-2xl">Organizer profile</h2>
      <p className="mt-1 text-sm text-muted">Shown on your campaigns. Investors see the organization, never your email.</p>
      {q.data === null && (
        <Alert tone="info" className="mt-4">
          Add your organization name before you submit your first campaign.
        </Alert>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <TextInput label="Organization name" {...bind('organizationName')} />
        <TextInput label="District" optional {...bind('district')} />
        <div className="sm:col-span-2">
          <TextInput label="Website" optional type="url" placeholder="https://" {...bind('website')} />
        </div>
        <div className="sm:col-span-2">
          <TextArea label="About the organization" optional {...bind('about')} />
        </div>
      </div>
      {msg && (
        <Alert tone={msg.tone} className="mt-4">
          {msg.text}
        </Alert>
      )}
      <SubmitButton busy={busy} className="btn btn-line mt-5">
        Save profile
      </SubmitButton>
    </form>
  );
}

export default function OrganizerPage() {
  const q = useQuery({ queryKey: ['my-campaigns'], queryFn: ({ signal }) => api.myCampaigns({ signal }) });
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <div className="flex flex-wrap items-end gap-4">
        <div className="mr-auto">
          <h1 className="text-4xl sm:text-5xl">My campaigns</h1>
          <p className="mt-3 max-w-2xl text-ink/75">
            Write a campaign, attach the proposal as a PDF and submit it. An administrator reviews it before it opens. You can edit a campaign
            while it is a draft or after changes are requested.
          </p>
        </div>
        <Link to="/organizer/campaigns/new" className="btn btn-brass">
          New campaign
        </Link>
      </div>

      <div className="mt-8">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Your campaigns could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[50rem] text-sm">
              <caption className="sr-only">Your campaigns</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">Campaign</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Next step</th>
                  <th scope="col" className="px-3 py-3 text-right font-semibold">Recorded</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Last change</th>
                </tr>
              </thead>
              <tbody>
                {q.isLoading ? (
                  <SkeletonRows cols={5} rows={4} />
                ) : q.data.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted">
                      No campaigns yet. Press &ldquo;New campaign&rdquo; to start one.
                    </td>
                  </tr>
                ) : (
                  q.data.map((c) => (
                    <tr key={c.id} className="border-b border-line/70 last:border-0">
                      <td className="px-4 py-3">
                        <Link to={`/organizer/campaigns/${c.id}`} className="link font-semibold">
                          {c.title}
                        </Link>
                        <span className="block text-xs text-muted">{CATEGORY_LABEL[c.categoryCode] || 'No category yet'}</span>
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="px-3 py-3 text-ink/80">{NEXT_STEP[c.status]}</td>
                      <td className="num px-3 py-3 text-right">
                        {c.targetAmountBdt ? (
                          <>
                            {tk(c.raisedBdt)}
                            <span className="block text-xs text-muted">of {tk(c.targetAmountBdt)}</span>
                          </>
                        ) : (
                          '–'
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted">{formatDateTime(c.updatedAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-10 max-w-3xl">
        <OrganizerProfileForm />
      </div>
    </PageShell>
  );
}
