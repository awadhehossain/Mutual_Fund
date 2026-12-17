import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Alert, SelectInput, SkeletonRows, StatusBadge, SubmitButton, TextArea, TextInput, formatDateTime } from '../../../components/ui';
import { ErrorState } from '../../funds/components/Bits';
import * as api from '../servicesApi';

export const COMPLAINT_CATEGORIES = [
  ['ACCOUNT', 'My account or sign-in'],
  ['FUND_DATA', 'Fund information or NAV'],
  ['CAMPAIGN', 'A crowdfunding campaign'],
  ['REQUEST', 'An investment or withdrawal request'],
  ['CONSULTATION', 'A consultation with an expert'],
  ['TECHNICAL', 'Something on the site is broken'],
  ['OTHER', 'Something else'],
];
export const CATEGORY_TEXT = Object.fromEntries(COMPLAINT_CATEGORIES);

function NewComplaint() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [form, setForm] = useState({ category: params.get('category') || '', subject: '', description: '', relatedLink: params.get('about') || '' });
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);
  const bind = (k) => ({ value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMsg(null);
    try {
      const c = await api.fileComplaint(form);
      if (file) {
        try {
          await api.attachEvidence(c.id, file);
        } catch (err) {
          // The complaint is filed; say plainly that the file wasn't added.
          qc.invalidateQueries({ queryKey: ['complaints'] });
          navigate(`/complaints/${c.id}?fileError=${encodeURIComponent(err.message)}`);
          return;
        }
      }
      qc.invalidateQueries({ queryKey: ['complaints'] });
      navigate(`/complaints/${c.id}`);
    } catch (err) {
      setErrors(err.fieldMap?.() || {});
      setMsg(err.fields?.length ? 'Some fields need attention.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="cert p-6 sm:p-7" onSubmit={submit} noValidate>
      <h2 className="text-2xl">File a complaint</h2>
      <p className="mt-1 text-sm text-muted">An administrator reads every complaint. You can follow it here and reply until it is resolved.</p>
      <div className="mt-5 grid gap-4">
        <SelectInput label="What is it about?" options={[['', 'Choose one'], ...COMPLAINT_CATEGORIES]} {...bind('category')} />
        <TextInput label="Subject" placeholder="The NAV on a fund page is out of date" {...bind('subject')} />
        <TextArea label="What happened" hint="What you saw, when, and what you expected instead." rows={5} {...bind('description')} />
        <TextInput label="Page it is about" optional placeholder="/funds/3" hint="Copy the part of the address after the site name, starting with /." {...bind('relatedLink')} />
        <div>
          <label htmlFor="complaint-file" className="text-sm font-semibold">
            Evidence <span className="font-normal text-muted">(optional)</span>
          </label>
          <input id="complaint-file" ref={fileInput} type="file" accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg" className="field mt-1.5" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <p className="mt-1 text-xs text-muted">A screenshot (PNG or JPEG) or a PDF, up to 5 MB. You can add two more later.</p>
        </div>
      </div>
      {msg && (
        <Alert tone="error" className="mt-4">
          {msg}
        </Alert>
      )}
      <SubmitButton busy={busy} className="btn btn-brass mt-5">
        File complaint
      </SubmitButton>
    </form>
  );
}

export default function ComplaintsPage() {
  const q = useQuery({ queryKey: ['complaints', 'mine'], queryFn: ({ signal }) => api.myComplaints({ signal }) });
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <h1 className="text-4xl sm:text-5xl">Complaints</h1>
      <p className="mt-3 max-w-2xl text-ink/75">Tell us when something is wrong: fund data, a campaign, a request, a consultation or the site itself.</p>
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.1fr]">
        <section aria-labelledby="my-complaints">
          <h2 id="my-complaints" className="text-2xl">
            Your complaints
          </h2>
          {q.isError ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} title="Your complaints could not be loaded" />
          ) : (
            <div className="cert mt-4 overflow-x-auto">
              <table className="w-full min-w-[30rem] text-sm">
                <caption className="sr-only">Your complaints</caption>
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th scope="col" className="px-4 py-3 font-semibold">Complaint</th>
                    <th scope="col" className="px-3 py-3 font-semibold">Status</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Last change</th>
                  </tr>
                </thead>
                <tbody>
                  {q.isLoading ? (
                    <SkeletonRows cols={3} rows={3} />
                  ) : q.data.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-muted">
                        No complaints. We hope it stays that way.
                      </td>
                    </tr>
                  ) : (
                    q.data.map((c) => (
                      <tr key={c.id} className="border-b border-line/70 last:border-0">
                        <td className="px-4 py-3">
                          <Link to={`/complaints/${c.id}`} className="link font-semibold">
                            {c.subject}
                          </Link>
                          <span className="num block text-xs text-muted">
                            {c.reference}, {CATEGORY_TEXT[c.category]}
                          </span>
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="px-4 py-3 text-muted">{formatDateTime(c.updatedAt)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <NewComplaint />
      </div>
    </PageShell>
  );
}
