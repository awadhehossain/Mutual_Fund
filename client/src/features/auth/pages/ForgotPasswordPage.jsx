import { useState } from 'react';
import { Link } from 'react-router';
import { Alert, SubmitButton, TextInput } from '../../../components/ui';
import * as authApi from '../authApi';
import AuthLayout, { AsideList } from '../components/AuthLayout';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      setResult({ tone: 'success', text: (await authApi.forgotPassword({ email })).message });
    } catch (err) {
      setErrors(err.fieldMap ? err.fieldMap() : {});
      setResult({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      intro="Enter the email you signed up with. We’ll send a link to choose a new password."
      aside={
        <AsideList
          heading="How reset works"
          items={[
            ['One link, one use', 'The link works once and expires after 30 minutes.'],
            ['Every device signs out', 'After the reset, sessions on other devices end.'],
            ['Same answer for everyone', 'We don’t say whether an email has an account, so nobody can check who uses FundBridge.'],
          ]}
        />
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {result && <Alert tone={result.tone}>{result.text}</Alert>}
        {result?.tone === 'success' && import.meta.env.DEV && (
          <Alert tone="info">Development: the email is saved in server/dev-outbox, and its link is printed in the API terminal.</Alert>
        )}
        <TextInput label="Email" type="email" autoComplete="email" required value={email} error={errors.email} onChange={(e) => setEmail(e.target.value)} />
        <SubmitButton busy={busy} busyText="Sending">
          Send reset link
        </SubmitButton>
        <p className="text-sm text-muted">
          Remembered it?{' '}
          <Link to="/login" className="link">
            Back to sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
