import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Alert, SelectInput, SkeletonRows, StatusBadge, SubmitButton, TextArea, TextInput } from '../../../components/ui';
import { ErrorState } from '../../funds/components/Bits';
import * as api from '../servicesApi';

const EMPTY = { headline: '', bio: '', specialties: '', languages: 'Bangla, English', qualifications: '', sessionMinutes: '30', acceptingBookings: true };

function ProfileForm() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['my-expert-profile'], queryFn: ({ signal }) => api.getMyExpertProfile({ signal }) });
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data)
      setForm({
        headline: q.data.headline,
        bio: q.data.bio || '',
        specialties: q.data.specialties.join(', '),
        languages: q.data.languages.join(', '),
        qualifications: q.data.qualifications || '',
        sessionMinutes: String(q.data.sessionMinutes),
        acceptingBookings: q.data.acceptingBookings,
      });
  }, [q.data]);
  const bind = (k) => ({ value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMsg(null);
    try {
      await api.saveMyExpertProfile({ ...form, sessionMinutes: Number(form.sessionMinutes) });
      setMsg({ tone: 'success', text: 'Profile saved.' });
      qc.invalidateQueries({ queryKey: ['my-expert-profile'] });
      qc.invalidateQueries({ queryKey: ['my-slots'] });
    } catch (err) {
      setErrors(err.fieldMap?.() || {});
      setMsg({ tone: 'error', text: err.fields?.length ? 'Some fields need attention.' : err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="cert p-6" onSubmit={save} noValidate>
      <h2 className="text-2xl">Your profile</h2>
      <p className="mt-1 text-sm text-muted">Shown on the public expert list. Your email is never shown.</p>
      {q.data === null && (
        <Alert tone="info" className="mt-4">
          Fill this in before adding free times.
        </Alert>
      )}
      <div className="mt-5 grid gap-4">
        <TextInput label="Headline" placeholder="Mutual fund basics and reading fund documents" {...bind('headline')} />
        <TextArea label="About you" optional rows={4} {...bind('bio')} />
        <TextInput label="What you can explain" optional hint="Separate with commas, up to 8." placeholder="Mutual fund basics, Risk and diversification" {...bind('specialties')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Languages" hint="Separate with commas." {...bind('languages')} />
          <SelectInput label="Session length" options={[['20', '20 minutes'], ['30', '30 minutes'], ['45', '45 minutes'], ['60', '60 minutes']]} {...bind('sessionMinutes')} />
        </div>
        <TextInput label="Qualifications" optional {...bind('qualifications')} />
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-note" checked={form.acceptingBookings} onChange={(e) => setForm((f) => ({ ...f, acceptingBookings: e.target.checked }))} />
          <span>
            <span className="font-semibold">Taking bookings</span>
            <span className="block text-sm text-muted">Turn off to hide your free times without removing them.</span>
          </span>
        </label>
      </div>
      {msg && (
        <Alert tone={msg.tone} className="mt-4">
          {msg.text}
        </Alert>
      )}
      <SubmitButton busy={busy} className="btn btn-brass mt-5">
        Save profile
      </SubmitButton>
    </form>
  );
}

const tomorrowBd = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date(Date.now() + 864e5));

function Availability() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['my-slots'], queryFn: ({ signal }) => api.getMySlots({ signal }) });
  const [date, setDate] = useState(tomorrowBd());
  const [time, setTime] = useState('15:00');
  const [weeks, setWeeks] = useState('1');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const r = await api.addSlots({ startsAt: api.bdLocalToIso(date, time), repeatWeeks: Number(weeks) });
      setMsg({
        tone: r.added ? 'success' : 'error',
        text: `${r.added} time${r.added === 1 ? '' : 's'} added.${r.skipped.length ? ` ${r.skipped.length} skipped because they overlap a time you already have.` : ''}`,
      });
      qc.setQueryData(['my-slots'], r.slots);
    } catch (err) {
      setMsg({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async (s) => {
    try {
      qc.setQueryData(['my-slots'], await api.withdrawSlot(s.id));
    } catch (err) {
      setMsg({ tone: 'error', text: err.message });
    }
  };
  return (
    <section className="cert p-6" aria-labelledby="availability">
      <h2 id="availability" className="text-2xl">
        Free times
      </h2>
      <p className="mt-1 text-sm text-muted">Bangladesh time. Each time lasts one session. Investors book at least 2 hours ahead.</p>
      <form className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end" onSubmit={add} noValidate>
        <TextInput label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <TextInput label="Start" type="time" step="300" value={time} onChange={(e) => setTime(e.target.value)} />
        <SelectInput label="Repeat" options={[['1', 'Once'], ['2', '2 weeks'], ['4', '4 weeks'], ['8', '8 weeks']]} value={weeks} onChange={(e) => setWeeks(e.target.value)} />
        <SubmitButton busy={busy} className="btn btn-line">
          Add time
        </SubmitButton>
      </form>
      {msg && (
        <Alert tone={msg.tone} className="mt-4">
          {msg.text}
        </Alert>
      )}
      <div className="relative mt-6 overflow-x-auto">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Your times could not be loaded" />
        ) : (
          <table className="w-full min-w-[32rem] text-sm">
            <caption className="sr-only">Your upcoming free and booked times</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th scope="col" className="py-2 pr-3 font-semibold">When</th>
                <th scope="col" className="px-3 py-2 font-semibold">Booking</th>
                <th scope="col" className="py-2 pl-3 font-semibold">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {q.isLoading ? (
                <SkeletonRows cols={3} rows={4} />
              ) : q.data.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 text-center text-muted">
                    No upcoming times. Add one above.
                  </td>
                </tr>
              ) : (
                q.data.map((s) => (
                  <tr key={s.id} className="border-b border-line/70 last:border-0">
                    <td className="num py-2.5 pr-3">{api.formatSlot(s.startsAt)}</td>
                    <td className="px-3 py-2.5">
                      {s.booking ? (
                        <Link to={`/consultations/${s.booking.id}`} className="link">
                          {s.booking.investorName}: {s.booking.topic}
                        </Link>
                      ) : (
                        <span className="text-muted">Free</span>
                      )}
                      {s.booking && (
                        <span className="ml-2">
                          <StatusBadge status={s.booking.status} />
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {!s.booking && (
                        <button type="button" className="text-xs font-semibold text-loss hover:underline" onClick={() => withdraw(s)}>
                          Remove<span className="sr-only"> {api.formatSlot(s.startsAt)}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}

export default function ExpertSettingsPage() {
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <div className="flex flex-wrap items-end gap-4">
        <h1 className="mr-auto text-4xl sm:text-5xl">Your expert page</h1>
        <Link to="/consultations" className="btn btn-line">
          Your consultations
        </Link>
      </div>
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.1fr]">
        <ProfileForm />
        <Availability />
      </div>
    </PageShell>
  );
}
