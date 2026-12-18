import { NavLink } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { getReviewCounts } from '../../manage/manageApi';
import { adminCampaigns } from '../../crowdfunding/campaignApi';
import { adminRequests } from '../../portfolio/portfolioApi';
import { adminComplaints } from '../../services/servicesApi';

/** Tabs between the admin screens. */
export default function AdminNav() {
  const counts = useQuery({ queryKey: ['admin-review-counts'], queryFn: getReviewCounts, refetchInterval: 60_000 });
  const waiting = counts.data ? counts.data.pendingNav + counts.data.fundsWaiting : 0;
  const campaigns = useQuery({ queryKey: ['admin-campaign-counts'], queryFn: () => adminCampaigns({ limit: 1 }).then((r) => r.meta.counts), refetchInterval: 60_000 });
  const reqs = useQuery({ queryKey: ['admin-request-counts'], queryFn: () => adminRequests({ status: 'PENDING_REVIEW' }).then((r) => r.meta.counts), refetchInterval: 60_000 });
  const reqWaiting = reqs.data ? reqs.data.investment + reqs.data.withdrawal : 0;
  const complaints = useQuery({ queryKey: ['admin-complaint-counts'], queryFn: () => adminComplaints({ status: 'OPEN' }).then((r) => r.meta.counts), refetchInterval: 60_000 });
  const openComplaints = complaints.data ? complaints.data.OPEN || 0 : 0;
  const toReview = campaigns.data ? (campaigns.data.SUBMITTED || 0) + (campaigns.data.UNDER_REVIEW || 0) : 0;
  const tab = ({ isActive }) =>
    `rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${isActive ? 'bg-note text-paper' : 'text-muted hover:bg-paper-2 hover:text-ink'}`;
  return (
    <nav aria-label="Administration" className="mb-6 flex flex-wrap gap-1 rounded-xl border border-line bg-paper-2/60 p-1 sm:inline-flex">
      <NavLink to="/admin/review" className={tab}>
        Review queue
        {waiting > 0 && <span className="num ml-1.5 rounded-full bg-brass px-1.5 text-xs text-ink">{waiting}</span>}
      </NavLink>
      <NavLink to="/admin/campaigns" className={tab}>
        Campaigns
        {toReview > 0 && <span className="num ml-1.5 rounded-full bg-brass px-1.5 text-xs text-ink">{toReview}</span>}
      </NavLink>
      <NavLink to="/admin/requests" className={tab}>
        Requests
        {reqWaiting > 0 && <span className="num ml-1.5 rounded-full bg-brass px-1.5 text-xs text-ink">{reqWaiting}</span>}
      </NavLink>
      <NavLink to="/admin/complaints" className={tab}>
        Complaints
        {openComplaints > 0 && <span className="num ml-1.5 rounded-full bg-brass px-1.5 text-xs text-ink">{openComplaints}</span>}
      </NavLink>
      <NavLink to="/admin/ai" className={tab}>
        AI assistant
      </NavLink>
      <NavLink to="/admin/users" className={tab}>
        Users and roles
      </NavLink>
      <NavLink to="/admin/audit" className={tab}>
        Audit log
      </NavLink>
    </nav>
  );
}
