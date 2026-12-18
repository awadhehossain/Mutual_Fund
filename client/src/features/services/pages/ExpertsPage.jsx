import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Rosette } from '../../../components/Guilloche';
import { Alert, Dialog, Spinner, TextArea, TextInput } from '../../../components/ui';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import { useAuth } from '../../auth/AuthContext';
import * as api from '../servicesApi';

export const EDUCATION_NOTE = 'Consultations are educational: an expert explains how things work, but does not tell you what to buy or sell.';

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

function Portrait({ name, size = 'h-14 w-14 text-lg' }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full border border-brass-2/60 bg-deep font-display text-brass-2 ${size}`}>
      {initials(name)}
    </span>
  );
}

const Tags = ({ items }) => (
  <ul className="flex flex-wrap gap-1.5">
    {items.map((t) => (
      <li key={t} className="chip chip-soft">
        {t}
      </li>
    ))}
  </ul>
);

export default function ExpertsPage() {
  const q = useQuery({ queryKey: ['experts'], queryFn: ({ signal }) => api.listExperts({ signal }) });
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <header className="flex flex-wrap items-end gap-6">
        <div className="mr-auto max-w-2xl">
          <h1 className="text-4xl sm:text-5xl">Talk to an expert</h1>
          <p className="mt-3 text-ink/75">Book a short session to understand funds, fees, risk or a campaign&rsquo;s documents. {EDUCATION_NOTE}</p>
        </div>
        <Rosette size={110} preset="medallion" className="hidden opacity-60 lg:block" />
      </header>
      <div className="mt-8">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Experts could not be loaded" />
        ) : q.isLoading ? (
          <SkeletonBlock className="h-56" />
        ) : q.data.length === 0 ? (
          <p className="cert p-8 text-center text-muted">No experts are listed yet.</p>
        ) : (
          <ul className="grid gap-5 md:grid-cols-2">
            {q.data.map((e) => (
              <li key={e.id} className="cert flex flex-col p-6">
                <div className="flex gap-4">
                  <Portrait name={e.name} />
                  <div className="min-w-0">
                    <h2 className="text-2xl leading-tight">
                      <Link to={`/experts/${e.id}`} className="hover:underline">
                        {e.name}
                      </Link>
                    </h2>
                    <p className="mt-1 text-sm text-ink/80">{e.headline}</p>
                  </div>
                </div>
                <div className="mt-4">
                  <Tags items={e.specialties} />
                </div>
                <p className="mt-3 text-sm text-muted">
                  {e.languages.join(' and ')}, {e.sessionMinutes}-minute sessions
                </p>
                <div className="mt-auto pt-5">
                  {e.nextSlots.length ? (
                    <>
                      <p className="text-xs font-semibold text-muted">Next free times (Bangladesh time)</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {e.nextSlots.map((s) => (
                          <span key={s.id} className="num rounded-md border border-note/30 px-2 py-1 text-xs font-semibold text-note">
                            {api.formatSlot(s.startsAt)}
                          </span>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-muted">{e.acceptingBookings ? 'No free times right now.' : 'Not taking bookings right now.'}</p>
                  )}
                  <Link to={`/experts/${e.id}`} className="btn btn-line btn-sm mt-4">
                    See all times{e.openSlotCount ? ` (${e.openSlotCount})` : ''}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PageShell>
  );
}

function BookDialog({ expert, slot, onClose }) {
  const qc = useQueryClient();
  const [topic, setTopic] = useState('');
  const [question, setQuestion] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      setDone(await api.bookConsultation({ slotId: slot.id, topic, question }));
      qc.invalidateQueries({ queryKey: ['expert', String(expert.id)] });
      qc.invalidateQueries({ queryKey: ['experts'] });
      qc.invalidateQueries({ queryKey: ['consultations'] });
    } catch (err) {
      setErrors(err.fieldMap?.() || {});
      setError(err.fields?.length ? null : err.message);
      if (err.status === 409) qc.invalidateQueries({ queryKey: ['expert', String(expert.id)] });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={() => !busy && onClose()} title={done ? 'Request sent' : `Book ${api.formatSlot(slot.startsAt)}`}>
      {done ? (
        <div role="status">
          <Alert tone="success">{expert.name} will confirm or decline your request. You will get a notification either way.</Alert>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-line" onClick={onClose}>
              Close
            </button>
            <Link to={`/consultations/${done.id}`} className="btn btn-brass">
              Open the consultation
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <p className="text-sm text-ink/80">
            With <strong>{expert.name}</strong>, {expert.sessionMinutes} minutes, Bangladesh time.
          </p>
          <div className="mt-4 grid gap-4">
            <TextInput label="What do you want to talk about?" placeholder="How NAV and market price differ" value={topic} error={errors.topic} onChange={(e) => setTopic(e.target.value)} />
            <TextArea label="Your question" optional hint="Only the expert sees it. Don't include passwords or account numbers." rows={3} value={question} error={errors.question} onChange={(e) => setQuestion(e.target.value)} />
          </div>
          <p className="mt-3 text-xs text-muted">{EDUCATION_NOTE} The expert sees your name and what you write here, nothing else.</p>
          {error && (
            <Alert tone="error" className="mt-3">
              {error}
            </Alert>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn btn-line" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn-brass" disabled={busy} aria-busy={busy}>
              {busy && <Spinner />} Send request
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

export function ExpertPage() {
  const { id } = useParams();
  const { pathname } = useLocation();
  const { status, hasRole } = useAuth();
  const q = useQuery({ queryKey: ['expert', id], queryFn: ({ signal }) => api.getExpert(id, { signal }) });
  const [slot, setSlot] = useState(null);
  if (q.isLoading) {
    return (
      <PageShell className="wrap max-w-4xl pb-24 pt-10">
        <SkeletonBlock className="h-80" />
      </PageShell>
    );
  }
  if (q.isError) {
    return (
      <PageShell className="wrap max-w-xl pb-24 pt-10">
        <ErrorState error={q.error} title={q.error.status === 404 ? 'Expert not found' : 'This expert could not be loaded'} />
        <Link to="/experts" className="link mt-4 inline-block">
          All experts
        </Link>
      </PageShell>
    );
  }
  const e = q.data;
  const days = new Map();
  for (const s of e.openSlots) days.set(api.dayKey(s.startsAt), [...(days.get(api.dayKey(s.startsAt)) || []), s]);
  const canBook = status === 'signedIn' && hasRole('INVESTOR');
  return (
    <PageShell className="wrap max-w-4xl pb-28 pt-8 sm:pt-12">
      <Link to="/experts" className="link text-sm">
        All experts
      </Link>
      <header className="cert-deep mt-3 overflow-hidden p-6 sm:p-8">
        <Rosette size={300} tone="deep" spin className="pointer-events-none absolute -right-24 -top-24 opacity-25" />
        <div className="relative flex flex-wrap gap-5">
          <Portrait name={e.name} size="h-20 w-20 text-2xl" />
          <div className="min-w-0 flex-1">
            <h1 className="text-3xl text-[#f3ead0] sm:text-4xl">{e.name}</h1>
            <p className="mt-2 max-w-[60ch] text-lg text-[#e8f1ec]">{e.headline}</p>
            <p className="mt-2 text-sm text-mint">
              {e.languages.join(' and ')}, {e.sessionMinutes}-minute sessions{e.qualifications ? `. ${e.qualifications}` : ''}
            </p>
          </div>
        </div>
      </header>
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-[1fr_1.2fr]">
        <section>
          <h2 className="text-2xl">About</h2>
          <p className="mt-3 whitespace-pre-wrap leading-relaxed text-ink/85">{e.bio || 'No description yet.'}</p>
          <div className="mt-4">
            <Tags items={e.specialties} />
          </div>
          <p className="mt-5 text-sm text-muted">{EDUCATION_NOTE}</p>
        </section>
        <section aria-labelledby="times">
          <h2 id="times" className="text-2xl">
            Free times
          </h2>
          <p className="mt-1 text-sm text-muted">Bangladesh time. Book at least 2 hours ahead.</p>
          {!canBook && (
            <p className="mt-3 text-sm">
              {status === 'signedIn' ? (
                'Only investor accounts can book a consultation.'
              ) : (
                <Link to={`/login?next=${encodeURIComponent(pathname)}`} className="link font-semibold">
                  Sign in to book a time
                </Link>
              )}
            </p>
          )}
          {days.size === 0 ? (
            <p className="cert mt-4 p-6 text-center text-muted">{e.acceptingBookings ? 'No free times in the next 30 days.' : 'Not taking bookings right now.'}</p>
          ) : (
            <ul className="mt-4 space-y-4">
              {[...days.entries()].map(([day, list]) => (
                <li key={day}>
                  <p className="text-sm font-semibold">{api.formatDay(list[0].startsAt)}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {list.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        disabled={!canBook}
                        onClick={() => setSlot(s)}
                        className="num rounded-lg border border-note/40 bg-white/60 px-3 py-2 text-sm font-semibold text-note transition-colors hover:bg-note hover:text-paper disabled:cursor-default disabled:opacity-70 disabled:hover:bg-white/60 disabled:hover:text-note"
                      >
                        {api.formatTime(s.startsAt)}
                        <span className="sr-only"> on {api.formatDay(s.startsAt)}</span>
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {slot && <BookDialog expert={e} slot={slot} onClose={() => setSlot(null)} />}
    </PageShell>
  );
}
