import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageShell } from '../../../components/Motion';
import { Alert, Dialog, SkeletonRows, Spinner, StatusBadge, TextArea, TextInput, formatDateTime } from '../../../components/ui';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import { useAuth } from '../../auth/AuthContext';
import { EDUCATION_NOTE } from './ExpertsPage';
import * as api from '../servicesApi';

const isUpcoming = (b) => ['REQUESTED', 'CONFIRMED'].includes(b.status) && new Date(b.endsAt) > new Date();

export default function ConsultationsPage() {
  const { hasRole } = useAuth();
  const q = useQuery({ queryKey: ['consultations'], queryFn: ({ signal }) => api.myConsultations({ signal }) });
  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <div className="flex flex-wrap items-end gap-4">
        <div className="mr-auto">
          <h1 className="text-4xl sm:text-5xl">Consultations</h1>
          <p className="mt-3 max-w-2xl text-ink/75">{EDUCATION_NOTE}</p>
        </div>
        {hasRole('INVESTOR') && (
          <Link to="/experts" className="btn btn-brass">
            Book a consultation
          </Link>
        )}
        {hasRole('EXPERT') && (
          <Link to="/expert" className="btn btn-line">
            Your profile and free times
          </Link>
        )}
      </div>
      <div className="mt-8">
        {q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} title="Consultations could not be loaded" />
        ) : (
          <div className="cert overflow-x-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <caption className="sr-only">Your consultations</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-3 font-semibold">When (Bangladesh time)</th>
                  <th scope="col" className="px-3 py-3 font-semibold">With</th>
                  <th scope="col" className="px-3 py-3 font-semibold">Topic</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {q.isLoading ? (
                  <SkeletonRows cols={4} rows={3} />
                ) : q.data.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-muted">
                      No consultations yet.
                    </td>
                  </tr>
                ) : (
                  q.data.map((b) => (
                    <tr key={b.id} className={`border-b border-line/70 last:border-0 ${isUpcoming(b) ? '' : 'text-ink/70'}`}>
                      <td className="num px-4 py-3">
                        <Link to={`/consultations/${b.id}`} className="link font-semibold">
                          {api.formatSlot(b.startsAt)}
                        </Link>
                        {isUpcoming(b) && <span className="block text-xs text-note">Upcoming</span>}
                      </td>
                      <td className="px-3 py-3">
                        {b.role === 'INVESTOR' ? b.expert.name : b.investor.name}
                        <span className="block text-xs text-muted">{b.role === 'INVESTOR' ? 'Expert' : 'Investor'}</span>
                      </td>
                      <td className="px-3 py-3">{b.topic}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={b.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageShell>
  );
}

const MOVE = {
  CONFIRMED: { action: 'confirm', label: 'Confirm', tone: 'brass' },
  DECLINED: { action: 'decline', label: 'Decline', tone: 'line' },
  CANCELLED: { action: 'cancel', label: 'Cancel consultation', tone: 'danger' },
  COMPLETED: { action: 'complete', label: 'Mark completed', tone: 'brass' },
};

function MoveDialog({ b, move, onClose, onDone }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const meta = MOVE[move.to];
  const field = move.to === 'CONFIRMED' ? 'meetingLink' : move.to === 'COMPLETED' ? 'note' : 'reason';
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.moveConsultation(b.id, meta.action, text.trim() ? { [field]: text.trim() } : {});
      onDone();
    } catch (err) {
      setError(err.fieldMap?.()[field] || err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={() => !busy && onClose()} title={`${meta.label}?`}>
      <form onSubmit={submit} noValidate>
        <p className="text-sm text-ink/80">
          {api.formatSlot(b.startsAt)}: {b.topic}
        </p>
        <div className="mt-4">
          {move.to === 'CONFIRMED' ? (
            <TextInput label="Meeting link" optional placeholder="https://" hint="An https:// link to the video call. You can also send it later as a message." value={text} onChange={(e) => setText(e.target.value)} error={error} />
          ) : (
            <TextArea
              label={move.to === 'COMPLETED' ? 'Note for the investor' : 'Reason'}
              optional={!move.reasonRequired}
              hint={move.to === 'COMPLETED' ? 'A short summary of what you covered.' : 'The other person will see it.'}
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              error={error}
            />
          )}
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={onClose} disabled={busy}>
            Go back
          </button>
          <button type="submit" className="btn btn-brass" disabled={busy || (move.reasonRequired && text.trim().length < 5)} aria-busy={busy}>
            {busy && <Spinner />} {meta.label}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function Messages({ b }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['consultation-messages', b.id], queryFn: ({ signal }) => api.getMessages(b.id, 0, { signal }), refetchInterval: 10_000 });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const end = useRef(null);
  const count = q.data?.length || 0;
  useEffect(() => {
    if (count && end.current) end.current.scrollIntoView({ block: 'nearest' });
  }, [count]);
  return (
    <section className="cert flex flex-col p-5 sm:p-6" aria-labelledby="messages">
      <h2 id="messages" className="text-xl">
        Messages
      </h2>
      <p className="text-xs text-muted">Only you and {b.role === 'INVESTOR' ? b.expert.name : b.investor.name} can read these. New messages appear on their own.</p>
      <div className="mt-4 max-h-[26rem] space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {q.isLoading && <SkeletonBlock className="h-24" />}
        {q.data && q.data.length === 0 && <p className="py-6 text-center text-sm text-muted">No messages yet.</p>}
        {q.data?.map((m) => (
          <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${m.mine ? 'rounded-br-sm bg-note text-paper' : 'rounded-bl-sm border border-line bg-white/80'}`}>
              <p className={`text-[11px] ${m.mine ? 'text-mint' : 'text-muted'}`}>
                {m.mine ? 'You' : m.senderName}, {formatDateTime(m.createdAt)}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap">{m.body}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {b.canMessage ? (
        <form
          className="mt-4 flex gap-2 border-t border-line pt-4"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim()) return;
            setBusy(true);
            setError(null);
            try {
              const list = await api.sendMessage(b.id, text.trim());
              qc.setQueryData(['consultation-messages', b.id], list);
              setText('');
            } catch (err) {
              setError(err.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label htmlFor="message-text" className="sr-only">
            Message
          </label>
          <input id="message-text" className="field" value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a message" maxLength={2000} autoComplete="off" />
          <button type="submit" className="btn btn-brass shrink-0" disabled={busy} aria-busy={busy}>
            {busy && <Spinner />} Send
          </button>
        </form>
      ) : (
        <p className="mt-4 border-t border-line pt-4 text-sm text-muted">This consultation is closed for messages.</p>
      )}
      {error && (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      )}
    </section>
  );
}

export function ConsultationDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['consultation', id], queryFn: ({ signal }) => api.getConsultation(id, { signal }) });
  const [move, setMove] = useState(null);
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
        <ErrorState error={q.error} title={q.error.status === 404 ? 'Consultation not found' : 'The consultation could not be loaded'} />
        <Link to="/consultations" className="link mt-4 inline-block">
          Your consultations
        </Link>
      </PageShell>
    );
  }
  const b = q.data;
  const other = b.role === 'INVESTOR' ? b.expert.name : b.investor.name;
  return (
    <PageShell className="wrap max-w-5xl pb-28 pt-8 sm:pt-12">
      <Link to="/consultations" className="link text-sm">
        Your consultations
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-3xl sm:text-4xl">{b.topic}</h1>
        <StatusBadge status={b.status} />
      </div>
      <p className="num mt-1 text-ink/80">
        {api.formatSlot(b.startsAt)} to {api.formatTime(b.endsAt)}, Bangladesh time, with {other}
      </p>
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-6">
          <section className="cert p-5 sm:p-6">
            {b.role === 'INVESTOR' ? (
              <>
                <h2 className="text-xl">Your expert</h2>
                <p className="mt-2">
                  <Link to={`/experts/${b.expert.id}`} className="link font-semibold">
                    {b.expert.name}
                  </Link>
                </p>
                {b.expert.headline && <p className="text-sm text-ink/75">{b.expert.headline}</p>}
              </>
            ) : (
              <>
                <h2 className="text-xl">Investor</h2>
                <p className="mt-2 font-semibold">{b.investor.name}</p>
                <p className="text-xs text-muted">You see only what they wrote here: no email, portfolio or other data.</p>
              </>
            )}
            {b.question && (
              <div className="mt-4 border-t border-line pt-4">
                <p className="text-sm font-semibold">Question</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-ink/85">{b.question}</p>
              </div>
            )}
            {b.meetingLink && (
              <p className="mt-4 text-sm">
                Meeting link:{' '}
                <a href={b.meetingLink} target="_blank" rel="noopener noreferrer" className="link break-all">
                  {b.meetingLink}
                </a>
              </p>
            )}
            {b.status === 'DECLINED' && b.expertNote && <Alert className="mt-4">Reason: {b.expertNote}</Alert>}
            {b.status === 'CANCELLED' && (
              <Alert className="mt-4">
                Cancelled by the {b.cancelledBy === 'INVESTOR' ? 'investor' : 'expert'}
                {b.cancelReason ? `: ${b.cancelReason}` : '.'}
              </Alert>
            )}
            {b.status === 'COMPLETED' && b.expertNote && <Alert tone="success" className="mt-4">Expert&rsquo;s note: {b.expertNote}</Alert>}
            {b.status === 'REQUESTED' && <p className="mt-4 text-sm text-muted">{b.role === 'INVESTOR' ? 'Waiting for the expert to confirm.' : 'Confirm or decline before the start time, or it expires.'}</p>}
          </section>
          {b.allowedMoves.length > 0 && (
            <section className="cert flex flex-wrap gap-2 p-5">
              {b.allowedMoves.map((m) => (
                <button
                  key={m.to}
                  type="button"
                  className={`btn btn-sm ${MOVE[m.to].tone === 'brass' ? 'btn-brass' : 'btn-line'} ${MOVE[m.to].tone === 'danger' ? 'border-loss text-loss' : ''}`}
                  onClick={() => setMove(m)}
                >
                  {MOVE[m.to].label}
                </button>
              ))}
            </section>
          )}
          <p className="text-xs text-muted">{EDUCATION_NOTE}</p>
        </div>
        <Messages b={b} />
      </div>
      {move && (
        <MoveDialog
          b={b}
          move={move}
          onClose={() => setMove(null)}
          onDone={() => {
            setMove(null);
            qc.invalidateQueries({ queryKey: ['consultation', id] });
            qc.invalidateQueries({ queryKey: ['consultations'] });
          }}
        />
      )}
    </PageShell>
  );
}
