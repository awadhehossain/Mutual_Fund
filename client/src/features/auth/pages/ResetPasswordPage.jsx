import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert, PasswordInput, PasswordRules, SubmitButton } from '../../../components/ui';
import * as authApi from '../authApi';
import AuthLayout, { AsideList } from '../components/AuthLayout';

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      setResult({ tone: 'success', text: (await authApi.resetPassword({ token, password })).message });
    } catch (err) {
      const pw = (err.fields || []).filter((f) => f.field === 'password').map((f) => f.message);
      setErrors(pw.length ? { password: pw.join(' ') } : {});
      setResult({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const done = result?.tone === 'success';
  return (
    <AuthLayout
      title="Choose a new password"
      intro={token ? 'Pick a password you don’t use anywhere else.' : undefined}
      aside={<AsideList heading="Keep it safe" items={[['Use something new', 'A password you don’t use on other sites.'], ['Make it longer', 'Longer passwords are harder to guess than short complex ones.']]} />}
    >
      {!token ? (
        <Alert>
          This page needs the link from the reset email.{' '}
          <Link to="/forgot-password" className="underline">
            Ask for a new link
          </Link>
          .
        </Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          {result && (
            <Alert tone={result.tone}>
              {result.text}{' '}
              {done && (
                <Link to="/login" className="font-semibold underline">
                  Sign in
                </Link>
              )}
              {result.tone === 'error' && result.text.includes('Ask for a new one') && (
                <Link to="/forgot-password" className="font-semibold underline">
                  Ask for a new link
                </Link>
              )}
            </Alert>
          )}
          {!done && (
            <>
              <div>
                <PasswordInput label="New password" autoComplete="new-password" required value={password} error={errors.password} onChange={(e) => setPassword(e.target.value)} />
                <PasswordRules value={password} />
              </div>
              <SubmitButton busy={busy} busyText="Saving">
                Save new password
              </SubmitButton>
            </>
          )}
        </form>
      )}
    </AuthLayout>
  );
}
