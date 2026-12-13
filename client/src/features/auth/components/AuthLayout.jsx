import { PageShell } from '../../../components/Motion';
import { Rosette, WaveBand } from '../../../components/Guilloche';

/** Sign-in pages: a dark note panel beside the form (stacked on phones). */
export default function AuthLayout({ title, intro, aside, children }) {
  return (
    <PageShell className="wrap pb-20 pt-8 sm:pt-12">
      <div className="grid overflow-hidden rounded-[14px] border border-line bg-[#fbfcf9] lg:grid-cols-[0.85fr_1.15fr]">
        <aside className="relative hidden overflow-hidden bg-deep p-10 text-mint lg:block">
          <WaveBand className="absolute inset-x-0 top-0 block h-3 w-full" />
          <Rosette size={420} tone="deep" spin className="pointer-events-none absolute -bottom-40 -left-32 opacity-40" />
          <div className="relative">{aside}</div>
        </aside>
        <div className="p-6 sm:p-10 lg:p-14">
          <h1 className="text-[2.2rem] sm:text-[2.6rem]">{title}</h1>
          {intro && <p className="mt-2 max-w-md text-ink/75">{intro}</p>}
          <div className="mt-8 max-w-md">{children}</div>
        </div>
      </div>
    </PageShell>
  );
}

export function AsideList({ heading, items }) {
  return (
    <>
      <h2 className="text-3xl text-[#f3ead0]">{heading}</h2>
      <ul className="mt-6 space-y-4">
        {items.map(([title, text]) => (
          <li key={title} className="flex gap-3">
            <span aria-hidden="true" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border border-brass-2 bg-brass/60" />
            <span>
              <span className="block font-semibold text-[#f3ead0]">{title}</span>
              <span className="text-sm text-mint/85">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
