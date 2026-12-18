import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { PageShell, EASE } from '../../../components/Motion';
import { Alert, Dialog, Spinner } from '../../../components/ui';
import { ErrorState, SkeletonBlock } from '../../funds/components/Bits';
import { useAuth } from '../../auth/AuthContext';
import { getFund } from '../../funds/api/fundsApi';
import { getCampaign } from '../../crowdfunding/campaignApi';
import AnswerCard from '../components/AnswerCard';
import * as api from '../assistantApi';

const MAX = 1000;
const shortWhen = (iso) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
const BANGLA = /[\u0980-\u09FF]/;

const SUGGESTIONS = {
  GENERAL: ['What is NAV?', 'What is the difference between an open-end and a closed-end fund?', 'What does all-or-nothing funding mean?', 'এক্সপেন্স রেশিও কী?'],
  FUND: ['What is the latest NAV of this fund?', 'What dividends has this fund paid?', 'Who manages this fund?', 'এই ফান্ডের সর্বশেষ NAV কত?'],
  CAMPAIGN: ['What are the risks of this project?', 'How will the money be used?', 'What is the return model?', 'এই প্রকল্পের ঝুঁকি কী?'],
  PORTFOLIO: ['Explain how my holdings are spread', 'How concentrated are my fund holdings?', 'আমার পোর্টফোলিও কীভাবে ভাগ করা আছে?'],
};

const SCOPE_NOTE = {
  GENERAL: 'Answers come from the FundBridge glossary and the published fund and campaign documents.',
  FUND: "Answers come from this fund's FundBridge data and its published documents.",
  CAMPAIGN: "Answers come from this campaign's published documents.",
  PORTFOLIO: 'Answers use the percentages in your simulated portfolio. No fund names or amounts are sent to the assistant.',
};

/** The scope a new conversation starts with, from ?fund=, ?campaign= or ?portfolio=. */
function scopeFromParams(params) {
  const id = (k) => (/^\d{1,10}$/.test(params.get(k) || '') ? Number(params.get(k)) : null);
  if (id('fund')) return { type: 'FUND', id: id('fund') };
  if (id('campaign')) return { type: 'CAMPAIGN', id: id('campaign') };
  if (params.get('portfolio')) return { type: 'PORTFOLIO', id: null };
  return { type: 'GENERAL', id: null };
}

function useScopeLabel(scope) {
  return useQuery({
    queryKey: ['ai-scope-label', scope.type, scope.id],
    enabled: scope.type === 'FUND' || scope.type === 'CAMPAIGN',
    queryFn: ({ signal }) =>
      scope.type === 'FUND' ? getFund(scope.id, { signal }).then((r) => r.data.name) : getCampaign(scope.id, { signal }).then((c) => c.title),
    retry: false,
    staleTime: 5 * 60_000,
  });
}

function ScopeLine({ type, label, linkTo }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <span className="chip chip-soft">{api.SCOPE_LABEL[type]}</span>
      {label &&
        (linkTo ? (
          <Link to={linkTo} className="link font-semibold">
            {label}
          </Link>
        ) : (
          <span className="font-semibold">{label}</span>
        ))}
    </p>
  );
}

const scopeLink = (type, id) => (type === 'FUND' ? `/funds/${id}` : type === 'CAMPAIGN' ? `/campaigns/${id}` : type === 'PORTFOLIO' ? '/portfolio' : null);

function UserBubble({ text, pending }) {
  const bn = BANGLA.test(text);
  return (
    <div className="flex justify-end">
      <p lang={bn ? 'bn' : 'en'} className={`max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-note px-4 py-2.5 text-paper ${bn ? 'font-bangla' : ''} ${pending ? 'opacity-80' : ''}`}>
        {text}
      </p>
    </div>
  );
}

function Thinking() {
  return (
    <div className="answer answer-thinking" role="status">
      <span className="thinking-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="text-sm text-muted">Reading the documents and data</span>
    </div>
  );
}

function History({ currentId, onPick }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['ai-conversations'], queryFn: ({ signal }) => api.listConversations({ signal }) });
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  return (
    <section aria-labelledby="history-title">
      <h2 id="history-title" className="text-lg">
        Earlier conversations
      </h2>
      {q.isLoading && <SkeletonBlock className="mt-3 h-32" />}
      {q.isError && <p className="mt-2 text-sm text-loss">Your conversations could not be loaded.</p>}
      {q.data && q.data.length === 0 && <p className="mt-2 text-sm text-muted">None yet. Your questions and answers are kept here until you delete them.</p>}
      {q.data && q.data.length > 0 && (
        <ul className="-mx-1 mt-3 space-y-1 px-1 lg:max-h-[calc(100vh-15rem)] lg:overflow-y-auto">
          {q.data.map((c) => (
            <li key={c.id} className={`group flex items-start gap-1 rounded-lg ${String(c.id) === String(currentId) ? 'bg-mint/70' : 'hover:bg-paper-2'}`}>
              <button type="button" className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left" onClick={() => onPick(c.id)} aria-current={String(c.id) === String(currentId) ? 'true' : undefined}>
                <span lang={BANGLA.test(c.title) ? 'bn' : 'en'} className={`block truncate text-sm font-semibold ${BANGLA.test(c.title) ? 'font-bangla' : ''}`}>
                  {c.title}
                </span>
                <span className="num block text-xs text-muted">
                  {api.SCOPE_LABEL[c.scopeType]}, {shortWhen(c.updatedAt)}
                </span>
              </button>
              <button
                type="button"
                className="mr-1 mt-1.5 shrink-0 rounded-md px-2 py-1 text-xs font-semibold text-muted hover:bg-[#fdeceb] hover:text-loss"
                onClick={() => {
                  setError(null);
                  setConfirm(c);
                }}
              >
                Delete<span className="sr-only"> conversation: {c.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={Boolean(confirm)} onClose={() => !busy && setConfirm(null)} title="Delete this conversation?">
        <p className="text-ink/80">Its questions and answers are removed for good. This doesn&rsquo;t change anything else on FundBridge.</p>
        {error && (
          <Alert className="mt-3" tone="error">
            {error}
          </Alert>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn btn-line" onClick={() => setConfirm(null)} disabled={busy}>
            Keep it
          </button>
          <button
            type="button"
            className="btn btn-brass"
            disabled={busy}
            aria-busy={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.deleteConversation(confirm.id);
                qc.setQueryData(['ai-conversations'], (old) => (old || []).filter((x) => x.id !== confirm.id));
                qc.removeQueries({ queryKey: ['ai-conversation', String(confirm.id)] });
                if (String(confirm.id) === String(currentId)) onPick(null);
                setConfirm(null);
              } catch (err) {
                setError(err.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner />} Delete conversation
          </button>
        </div>
      </Dialog>
    </section>
  );
}

function Composer({ disabled, unavailable, onSend, busy }) {
  const [text, setText] = useState('');
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);
  const send = async () => {
    const t = text.trim();
    if (!t || busy || disabled) return;
    const ok = await onSend(t);
    if (ok) setText('');
  };
  const over = text.length > MAX;
  return (
    <form
      className="composer"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label htmlFor="ask-text" className="sr-only">
        Your question
      </label>
      <textarea
        id="ask-text"
        ref={ref}
        rows={1}
        className={`min-h-11 w-full resize-none bg-transparent px-1 py-2 outline-none placeholder:text-[#7d8e86] ${BANGLA.test(text) ? 'font-bangla' : ''}`}
        placeholder={unavailable ? 'Asking is paused while the assistant is unavailable' : 'Ask in English or Bangla'}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        aria-describedby="ask-hint"
        aria-invalid={over || undefined}
      />
      <div className="flex items-center gap-3 border-t border-line/70 pt-2">
        <p id="ask-hint" className="mr-auto text-xs text-muted">
          Enter sends, Shift+Enter adds a line.{' '}
          <span className={`num ${over ? 'font-semibold text-loss' : ''}`}>
            {text.length}/{MAX}
          </span>
        </p>
        <button type="submit" className="btn btn-brass btn-sm" disabled={disabled || busy || !text.trim() || over} aria-busy={busy}>
          {busy && <Spinner />} Ask
        </button>
      </div>
    </form>
  );
}

export default function AssistantPage() {
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const [params, setParams] = useSearchParams();
  const conversationId = /^\d{1,10}$/.test(params.get('c') || '') ? params.get('c') : null;
  const newScope = scopeFromParams(params);

  const status = useQuery({
    queryKey: ['ai-status'],
    queryFn: ({ signal }) => api.getStatus({ signal }),
    refetchInterval: (q) => (q.state.data && !q.state.data.available ? 30_000 : false),
  });
  const conv = useQuery({
    queryKey: ['ai-conversation', conversationId],
    enabled: Boolean(conversationId),
    queryFn: ({ signal }) => api.getConversation(conversationId, { signal }),
    retry: false,
  });
  const label = useScopeLabel(newScope);

  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);
  const end = useRef(null);

  const scopeType = conversationId ? conv.data?.scopeType : newScope.type;
  const scopeId = conversationId ? conv.data?.scopeId : newScope.id;
  const scopeLabel = conversationId ? conv.data?.scopeLabel : newScope.type === 'PORTFOLIO' ? 'Your simulated portfolio' : label.data;
  const messages = conversationId ? conv.data?.messages || [] : [];
  const unavailable = status.data && !status.data.available;
  const portfolioNotAllowed = !conversationId && newScope.type === 'PORTFOLIO' && !hasRole('INVESTOR');
  const scopeMissing = !conversationId && (newScope.type === 'FUND' || newScope.type === 'CAMPAIGN') && label.isError;

  useEffect(() => {
    if (messages.length || pending) end.current?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }, [messages.length, pending, reduce]);

  const pick = (id) => {
    setError(null);
    setPending(null);
    setParams(id ? { c: String(id) } : {});
  };

  const onSend = async (text) => {
    setError(null);
    setPending(text);
    try {
      const body = conversationId ? { message: text, conversationId: Number(conversationId) } : { message: text, scope: newScope.type === 'GENERAL' ? undefined : { type: newScope.type, ...(newScope.id ? { id: newScope.id } : {}) } };
      const res = await api.ask(body);
      const key = ['ai-conversation', String(res.conversationId)];
      const userMsg = { id: `u${res.message.id}`, role: 'USER', content: text, language: res.message.language, createdAt: res.message.createdAt };
      qc.setQueryData(key, (old) => ({
        ...(old || { id: res.conversationId, title: text, scopeType: res.scope.type, scopeId: res.scope.id, scopeLabel: res.scope.label }),
        messages: [...(old?.messages || []), userMsg, res.message],
      }));
      qc.invalidateQueries({ queryKey: ['ai-conversations'] });
      if (!conversationId) setParams({ c: String(res.conversationId) }, { replace: true });
      setPending(null);
      return true;
    } catch (err) {
      setPending(null);
      if (err.code === 'AI_UNAVAILABLE') {
        setError('The assistant is temporarily unavailable. Everything else on FundBridge works as usual; try again in a minute.');
        qc.invalidateQueries({ queryKey: ['ai-status'] });
      } else {
        setError(err.message);
      }
      return false;
    }
  };

  let body;
  if (conversationId && conv.isLoading) body = <SkeletonBlock className="h-64" />;
  else if (conversationId && conv.isError)
    body = <ErrorState error={conv.error} title={conv.error.status === 404 ? 'This conversation was deleted or isn’t yours' : 'The conversation could not be loaded'} />;
  else if (portfolioNotAllowed) body = <Alert tone="info">Only investor accounts have a portfolio to explain.</Alert>;
  else if (scopeMissing)
    body = <ErrorState error={label.error} title={newScope.type === 'FUND' ? 'This fund isn’t listed' : 'This campaign isn’t open to you'} />;
  else
    body = (
      <>
        <div className="space-y-5" aria-live="polite">
          {messages.length === 0 && !pending && (
            <div className="py-2">
              <p className="text-sm text-ink/80">Try one of these, or write your own:</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {SUGGESTIONS[scopeType || 'GENERAL'].map((s) => (
                  <button
                    key={s}
                    type="button"
                    lang={BANGLA.test(s) ? 'bn' : 'en'}
                    className={`suggestion ${BANGLA.test(s) ? 'font-bangla' : ''}`}
                    disabled={unavailable || Boolean(pending)}
                    onClick={() => onSend(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) =>
            m.role === 'USER' ? (
              <UserBubble key={m.id} text={m.content} />
            ) : (
              <motion.div key={m.id} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }}>
                <AnswerCard message={m} />
              </motion.div>
            ),
          )}
          <AnimatePresence>
            {pending && (
              <motion.div key="pending" className="space-y-5" exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                <UserBubble text={pending} pending />
                <Thinking />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {error && (
          <Alert tone="error" className="mt-5">
            {error}
          </Alert>
        )}
        {unavailable && (
          <Alert tone="info" className="mt-5">
            The assistant is temporarily unavailable. Everything else on FundBridge works as usual, and your saved conversations stay here. This page checks again every 30 seconds.
          </Alert>
        )}
        <div className="mt-5">
          <Composer key={conversationId || `new-${newScope.type}-${newScope.id}`} disabled={unavailable || conv.isLoading} unavailable={unavailable} busy={Boolean(pending)} onSend={onSend} />
        </div>
        <div ref={end} />
      </>
    );

  return (
    <PageShell className="wrap pb-28 pt-8 sm:pt-12">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[17rem_1fr]">
        <aside className="order-2 lg:sticky lg:top-24 lg:order-1 lg:self-start">
          <button
            type="button"
            className="btn btn-line btn-sm mb-5 w-full"
            onClick={() => pick(null)}
          >
            New conversation
          </button>
          <History currentId={conversationId} onPick={pick} />
        </aside>

        <div className="order-1 min-w-0 lg:order-2">
          <h1 className="text-4xl sm:text-5xl">Ask about FundBridge</h1>
          <p className="mt-3 max-w-2xl text-ink/75">
            The assistant explains funds, campaigns and terms using FundBridge documents and data, and shows where each statement comes from. It doesn&rsquo;t tell you what to buy or contribute to, and it doesn&rsquo;t predict returns.
          </p>


          <section className="cert mt-6 p-5 sm:p-6" aria-label="Conversation">
            {scopeType && (
              <div className="mb-5 border-b border-line pb-4">
                <ScopeLine type={scopeType} label={scopeType === 'GENERAL' ? null : scopeLabel} linkTo={scopeLink(scopeType, scopeId)} />
                <p className="mt-1.5 text-xs text-muted">{SCOPE_NOTE[scopeType]}</p>
              </div>
            )}
            {body}
          </section>
          {status.data?.available && (
            <p className="mt-3 text-xs text-muted">
              {status.data.mode === 'DOCUMENTS_ONLY'
                ? `Answers are put together from ${status.data.documents} indexed document${status.data.documents === 1 ? '' : 's'} and FundBridge data, quoting their own words.`
                : `Answers are written by a language model from ${status.data.documents} indexed document${status.data.documents === 1 ? '' : 's'} and FundBridge data, and checked for sources before they are shown.`}
            </p>
          )}
        </div>
      </div>
    </PageShell>
  );
}
