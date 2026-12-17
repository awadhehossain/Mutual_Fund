import { NavLink } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import * as api from '../portfolioApi';

const tab = ({ isActive }) =>
  `rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors ${isActive ? 'bg-note text-paper' : 'text-ink/75 hover:bg-paper-2 hover:text-ink'}`;

export default function PortfolioNav() {
  const q = useQuery({ queryKey: ['portfolio'], queryFn: ({ signal }) => api.getPortfolio({ signal }) });
  const pending = q.data ? q.data.pending.investmentRequests + q.data.pending.withdrawalRequests : 0;
  return (
    <nav aria-label="Portfolio" className="mb-8 inline-flex flex-wrap gap-1 rounded-xl border border-line bg-white/60 p-1">
      <NavLink to="/portfolio" end className={tab}>
        Overview
      </NavLink>
      <NavLink to="/portfolio/requests" className={tab}>
        Requests
        {pending > 0 && <span className="num ml-1.5 rounded-full bg-brass px-1.5 text-xs text-ink">{pending}</span>}
      </NavLink>
      <NavLink to="/portfolio/history" className={tab}>
        History
      </NavLink>
    </nav>
  );
}
