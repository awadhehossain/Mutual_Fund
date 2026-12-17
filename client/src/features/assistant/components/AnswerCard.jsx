import { useState } from 'react';
import { formatDate } from '../../../lib/format';
import { formatDateTime } from '../../../components/ui';

const WORDS = {
  en: { explanation: 'Explanation', sources: 'Sources and data dates', declined: 'Not something the assistant answers', abstained: 'Not in the documents', page: 'p.', published: 'published', asOf: 'as of', ai: 'AI-generated', source: 'source' },
  bn: { explanation: 'ব্যাখ্যা', sources: 'উৎস ও তথ্যের তারিখ', declined: 'এই প্রশ্নের উত্তর দেওয়া হয় না', abstained: 'নথিতে পাওয়া যায়নি', page: 'পৃ.', published: 'প্রকাশ', asOf: 'তারিখ', ai: 'AI-লিখিত', source: 'উৎস' },
};

/** One line of the footnotes: what the source is and how current it is. */
function SourceLine({ s, w }) {
  if (s.kind === 'document') {
    return (
      <>
        <span className="font-semibold">{s.title}</span>
        {s.owner ? <span className="text-ink/75">, {s.owner}</span> : null}
        <span className="num text-ink/75">
          , {w.page} {s.page}
          {s.published ? `, ${w.published} ${formatDate(s.published)}` : ''}
        </span>
      </>
    );
  }
  if (s.kind === 'fund_data') {
    return (
      <>
        <span className="font-semibold">FundBridge fund data</span>
        <span className="text-ink/75">, {s.title}</span>
        {s.published && <span className="num text-ink/75">, {w.asOf} {formatDate(s.published)}</span>}
      </>
    );
  }
  // glossary and portfolio carry their date inside the citation already
  return <span className="font-semibold">{s.citation.replace(/^\[|\]$/g, '')}</span>;
}

/**
 * An assistant answer, set like an annotated document: the short answer, the explanation as a
 * list, and numbered footnotes for every source. Hovering or focusing a number lights its footnote.
 */
export default function AnswerCard({ message }) {
  const a = message.answer;
  const [hot, setHot] = useState(null);
  if (!a) return <p className="whitespace-pre-wrap text-sm">{message.content}</p>;
  const lang = a.language === 'bn' ? 'bn' : 'en';
  const w = WORDS[lang];
  const base = `src-${message.id}`;

  // A plain render function, not a component, so a re-render keeps keyboard focus on the number.
  const cite = (n) => (
    <a
      key={n}
      href={`#${base}-${n}`}
      className="cite"
      onMouseEnter={() => setHot(n)}
      onMouseLeave={() => setHot(null)}
      onFocus={() => setHot(n)}
      onBlur={() => setHot(null)}
      aria-label={`${w.source} ${n}`}
    >
      {n}
    </a>
  );
  /** Text with its citation numbers; the last word and the numbers never wrap apart. */
  const withCites = (text, list) => {
    if (!list || !list.length) return text;
    const i = text.trimEnd().lastIndexOf(' ');
    return (
      <>
        {text.slice(0, i + 1)}
        <span className="whitespace-nowrap">
          {text.slice(i + 1)}
          {list.map(cite)}
        </span>
      </>
    );
  };

  const tone = a.declined ? 'answer-declined' : a.abstained ? 'answer-abstained' : '';
  return (
    <article lang={lang} className={`answer ${tone} ${lang === 'bn' ? 'font-bangla' : ''}`} aria-label={w.ai}>
      <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
        <span className="font-semibold text-note">{w.ai}</span>
        <span className="num">{formatDateTime(message.createdAt)}</span>
      </p>
      {(a.declined || a.abstained) && <p className="mt-2 text-sm font-semibold text-ink">{a.declined ? w.declined : w.abstained}</p>}
      <p className={`mt-1.5 ${a.declined || a.abstained ? 'text-ink/85' : 'text-[1.06rem] leading-relaxed text-ink'}`}>
        {withCites(a.shortAnswer, a.shortCites)}
      </p>
      {a.bullets.length > 0 && (
        <div className="mt-3">
          <p className="text-sm font-semibold text-ink/80">{w.explanation}</p>
          <ul className="mt-1 space-y-1.5 text-[0.95rem]">
            {a.bullets.map((b, i) => (
              <li key={i} className="answer-bullet">
                {withCites(b.text, b.cites)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {a.needed && <p className="mt-3 text-sm text-ink/70">{a.needed}</p>}
      {a.sources.length > 0 && (
        <footer className="mt-4 border-t border-dashed border-brass/50 pt-3">
          <p className="text-xs font-semibold text-ink/70">{w.sources}</p>
          <ol className="mt-1.5 space-y-1 text-xs">
            {a.sources.map((s) => (
              <li key={s.n} id={`${base}-${s.n}`} tabIndex={-1} className={`footnote ${hot === s.n ? 'footnote-hot' : ''}`}>
                <span className="num footnote-n" aria-hidden="true">
                  {s.n}
                </span>
                <span className="min-w-0">
                  <SourceLine s={s} w={w} />
                </span>
              </li>
            ))}
          </ol>
        </footer>
      )}
      <p className="mt-3 text-[11px] leading-snug text-muted">{a.disclaimer}</p>
    </article>
  );
}
