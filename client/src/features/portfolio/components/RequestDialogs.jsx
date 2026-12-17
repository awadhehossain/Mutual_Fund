import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Dialog, Field, Spinner } from '../../../components/ui';
import { formatDate, formatMoney, formatNav } from '../../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import * as api from '../portfolioApi';

export const SimulatedBadge = ({ className = '' }) => (
  <span className={`chip bg-[#e9e4f7] text-[#3f2f7a] ${className}`} title="Simulated: no money or units really exist">
    Simulated
  </span>
);

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    for (const key of ['portfolio', 'portfolio-requests', 'portfolio-history', 'admin-requests', 'admin-request-counts']) qc.invalidateQueries({ queryKey: [key] });
  };
}

/** Estimated units for display only; the server works them out exactly when the request is approved. */
const estimateUnits = (amount, nav) => (amount > 0 && nav > 0 ? (amount / nav).toLocaleString('en-US', { maximumFractionDigits: 2 }) : null);

function Sent({ text, onClose }) {
  return (
    <div role="status">
      <Alert tone="success">{text}</Alert>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className="btn btn-line" onClick={onClose}>
          Close
        </button>
        <Link to="/portfolio/requests" className="btn btn-brass">
          See your requests
        </Link>
      </div>
    </div>
  );
}

/** "Simulate investment" on a fund page. Investors only; guests are sent to sign in. */
export function InvestButton({ fund, className = '' }) {
  const { status, hasRole } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  if (fund.status && fund.status !== 'PUBLISHED') return null;
  if (status !== 'signedIn') {
    return (
      <Link to={`/login?next=${encodeURIComponent(pathname)}`} className={`btn btn-brass min-h-11 px-4 ${className}`}>
        Sign in to simulate investing
      </Link>
    );
  }
  if (!hasRole('INVESTOR')) return null;
  return (
    <>
      <button type="button" className={`btn btn-brass min-h-11 px-4 ${className}`} onClick={() => setOpen(true)} data-ripple>
        Simulate investment
      </button>
      {open && <InvestDialog fund={fund} onClose={() => setOpen(false)} />}
    </>
  );
}

function InvestDialog({ fund, onClose }) {
  const refresh = useRefresh();
  const limits = useQuery({ queryKey: ['request-limits'], queryFn: ({ signal }) => api.getRequestLimits({ signal }), staleTime: 60_000 });
  const [amount, setAmount] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const key = useRef(null);
  const nav = Number(fund.latestNav);
  const min = Math.max(limits.data?.minRequestBdt || 0, Number(fund.minInvestmentBdt) || 0);
  const max = limits.data?.maxRequestBdt;

  const submit = async (e) => {
    e.preventDefault();
    const n = Number(amount);
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) return setError('Enter an amount in taka, like 10000.');
    if (min && n < min) return setError(`At least ${formatMoney(min)} for this fund.`);
    if (max && n > max) return setError(`At most ${formatMoney(max)}.`);
    setBusy(true);
    setError(null);
    key.current = key.current || api.newRequestKey();
    try {
      const r = await api.simulateInvestment({ fundId: fund.id, amountBdt: amount }, key.current);
      key.current = null;
      setSent(r.request);
      refresh();
    } catch (err) {
      if (err.status && err.status < 500) key.current = null;
      setError(err.fieldMap?.().amountBdt || err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Dialog open onClose={() => !busy && onClose()} title={sent ? 'Request sent' : 'Simulate an investment'}>
      {sent ? (
        <Sent text={`Your simulated request for ${formatMoney(sent.amountBdt)} in ${fund.name} is waiting for an administrator. Units are worked out when it is approved.`} onClose={onClose} />
      ) : (
        <form onSubmit={submit} noValidate>
          <p className="font-semibold">{fund.name}</p>
          <p className="mt-1 text-sm text-muted">
            Latest NAV {formatNav(fund.latestNav, 4) ? `Tk ${formatNav(fund.latestNav, 4)}` : 'not available'}
            {fund.latestNavDate ? ` on ${formatDate(fund.latestNavDate)}` : ''}
          </p>
          <div className="mt-4">
            <Field label="Amount (Tk)" error={error} hint={min ? `From ${formatMoney(min)}${max ? ` to ${formatMoney(max)}` : ''}.` : undefined}>
              {(a11y) => (
                <input
                  {...a11y}
                  inputMode="decimal"
                  autoComplete="off"
                  className={`field num text-lg ${error ? 'border-loss' : ''}`}
                  value={amount}
                  placeholder="10000"
                  onChange={(e) => {
                    setAmount(e.target.value.replace(/[^\d.]/g, ''));
                    setError(null);
                    key.current = null;
                  }}
                />
              )}
            </Field>
          </div>
          {estimateUnits(Number(amount), nav) && (
            <p className="num mt-2 text-sm">
              About <strong>{estimateUnits(Number(amount), nav)} units</strong> at today&rsquo;s latest NAV.
            </p>
          )}
          <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-ink/80">
            <li>An administrator reviews the request. On approval, units = amount ÷ the latest published NAV on or before today, to 6 decimal places.</li>
            {fund.fundType === 'CLOSED_END' && <li>This is a closed-end fund. In reality its units are bought on the stock exchange at market price, which can differ from NAV. Here they are valued at NAV.</li>}
            <li>
              <strong>Simulation only:</strong> no money is paid and no units are bought.
            </li>
          </ul>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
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

/** Withdraw simulated units from one holding. */
export function WithdrawDialog({ holding, onClose }) {
  const refresh = useRefresh();
  const [units, setUnits] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);
  const key = useRef(null);
  const est = Number(units) > 0 && holding.latestNav ? formatMoney(Math.round(Number(units) * Number(holding.latestNav) * 100) / 100) : null;

  const submit = async (e) => {
    e.preventDefault();
    if (!/^\d+(\.\d{1,6})?$/.test(units) || Number(units) <= 0) return setError('Enter units, with at most 6 decimal places.');
    setBusy(true);
    setError(null);
    key.current = key.current || api.newRequestKey();
    try {
      const r = await api.simulateWithdrawal({ fundId: holding.fundId, units }, key.current);
      key.current = null;
      setSent(r.request);
      refresh();
    } catch (err) {
      if (err.status && err.status < 500) key.current = null;
      setError(err.fieldMap?.().units || err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Dialog open onClose={() => !busy && onClose()} title={sent ? 'Request sent' : 'Simulate a withdrawal'}>
      {sent ? (
        <Sent text={`Your simulated withdrawal of ${sent.units} units of ${holding.fundName} is waiting for an administrator.`} onClose={onClose} />
      ) : (
        <form onSubmit={submit} noValidate>
          <p className="font-semibold">{holding.fundName}</p>
          <p className="num mt-1 text-sm text-muted">You hold {Number(holding.units).toLocaleString('en-US', { maximumFractionDigits: 6 })} simulated units.</p>
          <div className="mt-4">
            <Field label="Units to withdraw" error={error}>
              {(a11y) => (
                <div className="flex gap-2">
                  <input
                    {...a11y}
                    inputMode="decimal"
                    autoComplete="off"
                    className={`field num text-lg ${error ? 'border-loss' : ''}`}
                    value={units}
                    onChange={(e) => {
                      setUnits(e.target.value.replace(/[^\d.]/g, ''));
                      setError(null);
                      key.current = null;
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-line shrink-0"
                    onClick={() => {
                      setUnits(holding.units);
                      setError(null);
                      key.current = null;
                    }}
                  >
                    All
                  </button>
                </div>
              )}
            </Field>
          </div>
          {est && (
            <p className="num mt-2 text-sm">
              About <strong>{est}</strong> at the latest NAV. The exact amount uses the NAV on or before today, when an administrator approves.
            </p>
          )}
          <p className="mt-4 text-sm text-ink/80">
            <strong>Simulation only:</strong> nothing is sold and no money is paid out.
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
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
