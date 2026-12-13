import { useState } from 'react';
import { PageShell } from '../../../components/Motion';
import { Alert, PasswordInput, PasswordRules, RoleChips, SubmitButton, TextInput, formatDateTime } from '../../../components/ui';
import { setAccessToken } from '../../../lib/apiClient';
import { useAuth } from '../../auth/AuthContext';
import * as authApi from '../../auth/authApi';

function ProfileForm() {
  const { user, setUser } = useAuth();
  const [form, setForm] = useState({ fullName: user.fullName, phone: user.phone || '' });
  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setResult(null);
    try {
      const updated = await authApi.updateMe({ ...form, preferredLanguage: user.preferredLanguage });
      setUser(updated);
      setResult({ tone: 'success', text: 'Your details were saved.' });
    } catch (err) {
      setErrors(err.fieldMap ? err.fieldMap() : {});
      setResult({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="cert space-y-5 p-6 sm:p-8">
      <h2 className="text-2xl">Your details</h2>
      {result && <Alert tone={result.tone}>{result.text}</Alert>}
      <TextInput label="Full name" autoComplete="name" value={form.fullName} error={errors.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
      <TextInput label="Email" value={user.email} disabled hint="Your email is your sign-in name. An administrator can change it." />
      <TextInput
        label="Mobile number"
        optional
        type="tel"
        autoComplete="tel"
        value={form.phone}
        error={errors.phone}
        onChange={(e) => setForm({ ...form, phone: e.target.value })}
      />
      <SubmitButton busy={busy} busyText="Saving" className="btn btn-brass">
        Save details
      </SubmitButton>
    </form>
  );
}

function PasswordForm() {
  const { applySession, user } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setResult(null);
    try {
      const data = await authApi.changePassword(form);
      setAccessToken(data.accessToken);
      applySession({ accessToken: data.accessToken, user: data.user || user, expiresIn: 15 * 60 });
      setForm({ currentPassword: '', newPassword: '' });
      setResult({ tone: 'success', text: data.message });
    } catch (err) {
      const fields = err.fieldMap ? err.fieldMap() : {};
      const pw = (err.fields || []).filter((f) => f.field === 'newPassword').map((f) => f.message);
      if (pw.length) fields.newPassword = pw.join(' ');
      setErrors(fields);
      setResult({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="cert space-y-5 p-6 sm:p-8">
      <h2 className="text-2xl">Change password</h2>
      <p className="text-sm text-muted">Other devices are signed out; this one stays signed in.</p>
      {result && <Alert tone={result.tone}>{result.text}</Alert>}
      <PasswordInput
        label="Current password"
        autoComplete="current-password"
        value={form.currentPassword}
        error={errors.currentPassword}
        onChange={(e) => setForm({ ...form, currentPassword: e.target.value })}
      />
      <div>
        <PasswordInput
          label="New password"
          autoComplete="new-password"
          value={form.newPassword}
          error={errors.newPassword}
          onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
        />
        <PasswordRules value={form.newPassword} />
      </div>
      <SubmitButton busy={busy} busyText="Changing" className="btn btn-line">
        Change password
      </SubmitButton>
    </form>
  );
}

export default function AccountPage() {
  const { user } = useAuth();
  return (
    <PageShell className="wrap pb-24 pt-8 sm:pt-12">
      <h1 className="text-4xl sm:text-5xl">Account settings</h1>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-ink/75">
        Your roles: <RoleChips roles={user.roles} />
        {user.amcName && <span className="text-sm">for {user.amcName}</span>}
      </p>
      {user.lastLoginAt && <p className="mt-1 text-sm text-muted">Last sign-in: {formatDateTime(user.lastLoginAt)}</p>}
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <ProfileForm />
        <PasswordForm />
      </div>
    </PageShell>
  );
}
