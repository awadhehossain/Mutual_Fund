import { AnimatePresence } from 'motion/react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router';
import Header from './components/Header';
import { Logo } from './components/Guilloche';
import { PageShell } from './components/Motion';
import { CoinFlights, CompareDock } from './features/funds/components/CompareControls';
import FundComparePage from './features/funds/pages/FundComparePage';
import FundDetailPage from './features/funds/pages/FundDetailPage';
import FundListPage from './features/funds/pages/FundListPage';
import HomePage from './features/funds/pages/HomePage';
import LoginPage from './features/auth/pages/LoginPage';
import RegisterPage from './features/auth/pages/RegisterPage';
import ForgotPasswordPage from './features/auth/pages/ForgotPasswordPage';
import ResetPasswordPage from './features/auth/pages/ResetPasswordPage';
import { GuestOnly, RequireAuth, RequireRole } from './features/auth/components/Guards';
import DashboardPage from './features/account/pages/DashboardPage';
import AccountPage from './features/account/pages/AccountPage';
import AdminUsersPage from './features/admin/pages/AdminUsersPage';
import AdminAuditPage from './features/admin/pages/AdminAuditPage';
import AdminReviewPage from './features/admin/pages/AdminReviewPage';
import ManageFundsPage from './features/manage/pages/ManageFundsPage';
import ManageFundPage, { NewFundPage } from './features/manage/pages/ManageFundPage';
import WatchlistPage from './features/watchlist/WatchlistPage';
import { AmcListPage, AmcPage } from './features/funds/pages/AmcPages';
import MethodologyPage from './features/funds/pages/MethodologyPage';
import CampaignListPage from './features/crowdfunding/pages/CampaignListPage';
import CampaignDetailPage from './features/crowdfunding/pages/CampaignDetailPage';
import MyContributionsPage from './features/crowdfunding/pages/MyContributionsPage';
import OrganizerPage from './features/crowdfunding/pages/OrganizerPage';
import CampaignEditorPage, { NewCampaignPage } from './features/crowdfunding/pages/CampaignEditorPage';
import AdminCampaignsPage from './features/admin/pages/AdminCampaignsPage';
import AdminRequestsPage from './features/admin/pages/AdminRequestsPage';
import PortfolioPage from './features/portfolio/pages/PortfolioPage';
import RequestsPage from './features/portfolio/pages/RequestsPage';
import HistoryPage from './features/portfolio/pages/HistoryPage';
import NotificationsPage from './features/services/pages/NotificationsPage';
import ComplaintsPage from './features/services/pages/ComplaintsPage';
import ComplaintDetailPage from './features/services/pages/ComplaintDetailPage';
import AdminComplaintsPage from './features/admin/pages/AdminComplaintsPage';
import ExpertsPage, { ExpertPage } from './features/services/pages/ExpertsPage';
import ConsultationsPage, { ConsultationDetailPage } from './features/services/pages/ConsultationsPage';
import ExpertSettingsPage from './features/services/pages/ExpertSettingsPage';
import AssistantPage from './features/assistant/pages/AssistantPage';
import AdminAiPage from './features/admin/pages/AdminAiPage';
import { DATA_FILE_URL } from './lib/strings';

function Footer() {
  return (
    <footer className="border-t border-line bg-paper-2/70">
      <div className="wrap flex flex-wrap items-center gap-x-8 gap-y-3 py-8 text-sm text-muted">
        <span className="flex items-center gap-2 font-display text-base text-ink">
          <Logo size={26} /> FundBridge
        </span>
        <span>Unified mutual fund and crowdfunding platform, Software Engineering Lab project</span>
        <Link to="/amcs" className="link">
          Asset managers
        </Link>
        <Link to="/campaigns" className="link">
          Crowdfunding
        </Link>
        <Link to="/experts" className="link">
          Talk to an expert
        </Link>
        <Link to="/methodology" className="link">
          Methodology
        </Link>
        <a href={DATA_FILE_URL} download="bd-mutual-funds.json" className="link">
          Fund source data
        </a>
        <span className="sm:ml-auto">Simulated investments only. Not investment advice.</span>
      </div>
    </footer>
  );
}

function NotFound() {
  return (
    <PageShell className="wrap max-w-xl py-16">
      <div className="cert p-8">
        <h1 className="text-3xl">Page not found</h1>
        <p className="mt-2 text-muted">The address may be mistyped, or the page has moved.</p>
        <Link to="/funds" className="btn btn-brass mt-6">
          Browse funds
        </Link>
      </div>
    </PageShell>
  );
}

const signedIn = (page) => <RequireAuth>{page}</RequireAuth>;
const withRoles = (roles, page) => (
  <RequireAuth>
    <RequireRole roles={roles}>{page}</RequireRole>
  </RequireAuth>
);
const adminOnly = (page) => (
  <RequireAuth>
    <RequireRole role="ADMIN">{page}</RequireRole>
  </RequireAuth>
);

export default function App() {
  const location = useLocation();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-lg focus:bg-brass focus:px-4 focus:py-2 focus:text-ink">
        Skip to content
      </a>
      <Header />
      <div className="flex-1">
        <AnimatePresence mode="wait" initial={false} onExitComplete={() => window.scrollTo(0, 0)}>
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<HomePage />} />
            <Route path="/funds" element={<FundListPage />} />
            <Route path="/funds/:id" element={<FundDetailPage />} />
            <Route path="/compare" element={<FundComparePage />} />
            <Route path="/amcs" element={<AmcListPage />} />
            <Route path="/amcs/:name" element={<AmcPage />} />
            <Route path="/methodology" element={<MethodologyPage />} />
            <Route path="/campaigns" element={<CampaignListPage />} />
            <Route path="/campaigns/:id" element={<CampaignDetailPage />} />

            <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
            <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
            <Route path="/forgot-password" element={<GuestOnly><ForgotPasswordPage /></GuestOnly>} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            <Route path="/dashboard" element={signedIn(<DashboardPage />)} />
            <Route path="/account" element={signedIn(<AccountPage />)} />
            <Route path="/watchlist" element={withRoles(['INVESTOR'], <WatchlistPage />)} />
            <Route path="/manage" element={withRoles(['FUND_MANAGER', 'ADMIN'], <ManageFundsPage />)} />
            <Route path="/manage/funds/new" element={withRoles(['FUND_MANAGER', 'ADMIN'], <NewFundPage />)} />
            <Route path="/manage/funds/:id" element={withRoles(['FUND_MANAGER', 'ADMIN'], <ManageFundPage />)} />
            <Route path="/admin" element={<Navigate to="/admin/review" replace />} />
            <Route path="/admin/review" element={adminOnly(<AdminReviewPage />)} />
            <Route path="/admin/campaigns" element={adminOnly(<AdminCampaignsPage />)} />
            <Route path="/admin/requests" element={adminOnly(<AdminRequestsPage />)} />
            <Route path="/portfolio" element={withRoles(['INVESTOR'], <PortfolioPage />)} />
            <Route path="/portfolio/requests" element={withRoles(['INVESTOR'], <RequestsPage />)} />
            <Route path="/portfolio/history" element={withRoles(['INVESTOR'], <HistoryPage />)} />
            <Route path="/notifications" element={signedIn(<NotificationsPage />)} />
            <Route path="/complaints" element={signedIn(<ComplaintsPage />)} />
            <Route path="/complaints/:id" element={signedIn(<ComplaintDetailPage />)} />
            <Route path="/admin/complaints" element={adminOnly(<AdminComplaintsPage />)} />
            <Route path="/admin/complaints/:id" element={adminOnly(<ComplaintDetailPage admin />)} />
            <Route path="/experts" element={<ExpertsPage />} />
            <Route path="/experts/:id" element={<ExpertPage />} />
            <Route path="/consultations" element={withRoles(['INVESTOR', 'EXPERT'], <ConsultationsPage />)} />
            <Route path="/consultations/:id" element={withRoles(['INVESTOR', 'EXPERT'], <ConsultationDetailPage />)} />
            <Route path="/expert" element={withRoles(['EXPERT'], <ExpertSettingsPage />)} />
            <Route path="/assistant" element={signedIn(<AssistantPage />)} />
            <Route path="/admin/ai" element={adminOnly(<AdminAiPage />)} />
            <Route path="/admin/users" element={adminOnly(<AdminUsersPage />)} />
            <Route path="/contributions" element={withRoles(['INVESTOR'], <MyContributionsPage />)} />
            <Route path="/organizer" element={withRoles(['ORGANIZER'], <OrganizerPage />)} />
            <Route path="/organizer/campaigns/new" element={withRoles(['ORGANIZER'], <NewCampaignPage />)} />
            <Route path="/organizer/campaigns/:id" element={withRoles(['ORGANIZER'], <CampaignEditorPage />)} />
            <Route path="/admin/audit" element={adminOnly(<AdminAuditPage />)} />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </AnimatePresence>
      </div>
      <Footer />
      <CompareDock />
      <CoinFlights />
    </div>
  );
}
