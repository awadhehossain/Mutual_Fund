import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert, PasswordInput, SubmitButton, TextInput } from '../../../components/ui';
import { useAuth } from '../AuthContext';
import AuthLayout, { AsideList } from '../components/AuthLayout';

// Development builds list the demo accounts (one per role). They are left out of production builds.
const DEMO_ACCOUNTS = import.meta.env.DEV
  ? [
      ['Administrator', 'admin@fundbridge.test'],
      ['Investor', 'investor@fundbridge.test'],
      ['Fund manager', 'manager@fundbridge.test'],
      ['Project organizer', 'organizer@fundbridge.test'],
      ['Financial expert', 'expert@fundbridge.test'],
    ]
  : [];
const DEMO_PASSWORD = 'Fund@12345';

export default function LoginPage() {
  const { login } = useAuth();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      await login(form); // GuestOnly then sends the user on to ?next= or the dashboard
    } catch (err) {
      setErrors(err.fieldMap ? err.fieldMap() : {});
      setMessage(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in"
      intro={params.get('next') ? 'Sign in to continue to the page you opened.' : 'Welcome back to FundBridge.'}
      aside={
        <AsideList
          heading="One account, five roles"
          items={[
            ['Investors', 'Browse and compare funds and campaigns. Every investment here is simulated.'],
            ['Fund managers', 'Keep their AMC’s fund data and documents up to date.'],
            ['Project organizers', 'Submit crowdfunding campaigns for review.'],
            ['Financial experts', 'Offer consultations to investors.'],
            ['Administrators', 'Review submissions and manage who can do what.'],
          ]}
        />
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {message && <Alert>{message}</Alert>}
        <TextInput
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={form.email}
          error={errors.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <div>
          <PasswordInput
            autoComplete="current-password"
            required
            value={form.password}
            error={errors.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
          <Link to="/forgot-password" className="link mt-2 inline-block text-sm">
            Forgot your password?
          </Link>
        </div>
        <SubmitButton busy={busy} busyText="Signing in">
          Sign in
        </SubmitButton>
        <p className="text-sm text-muted">
          New to FundBridge?{' '}
          <Link to={`/register${params.get('next') ? `?next=${encodeURIComponent(params.get('next'))}` : ''}`} className="link">
            Create an account
          </Link>
        </p>
      </form>

      {DEMO_ACCOUNTS.length > 0 && (
        <section aria-labelledby="demo-heading" className="mt-10 rounded-lg border border-dashed border-brass/60 bg-[#fbf3de]/70 p-4">
          <h2 id="demo-heading" className="font-sans text-sm font-semibold text-brass-ink">
            Demo accounts (development only)
          </h2>
          <p className="mt-1 text-xs text-ink/70">
            Password for all: <span className="font-semibold">{DEMO_PASSWORD}</span>. Press one to fill the form.
          </p>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {DEMO_ACCOUNTS.map(([role, email]) => (
              <li key={email}>
                <button
                  type="button"
                  data-ripple
                  onClick={() => setForm({ email, password: DEMO_PASSWORD })}
                  className="w-full rounded-md border border-brass/30 bg-white/70 px-3 py-1.5 text-left text-sm transition hover:border-brass hover:bg-white"
                >
                  <span className="block font-semibold">{role}</span>
                  <span className="block truncate text-xs text-muted">{email}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </AuthLayout>
  );
}
