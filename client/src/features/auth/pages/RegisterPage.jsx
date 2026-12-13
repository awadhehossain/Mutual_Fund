import { useState } from 'react';
import { Link } from 'react-router';
import { Alert, PasswordInput, PasswordRules, SubmitButton, TextInput } from '../../../components/ui';
import { useAuth } from '../AuthContext';
import AuthLayout, { AsideList } from '../components/AuthLayout';

export default function RegisterPage() {
  const { register } = useAuth();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [understood, setUnderstood] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const onSubmit = async (e) => {
    e.preventDefault();
    if (!understood) {
      setErrors({ understood: 'Please confirm you understand that investments here are simulated.' });
      return;
    }
    setBusy(true);
    setErrors({});
    setMessage('');
    try {
      await register(form);
    } catch (err) {
      const fields = err.fieldMap ? err.fieldMap() : {};
      // The server can send several password problems; show them together under the field.
      const pw = (err.fields || []).filter((f) => f.field === 'password').map((f) => f.message);
      if (pw.length) fields.password = pw.join(' ');
      setErrors(fields);
      setMessage(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      intro="You start as an investor. Fund managers, organizers and experts get their role from an administrator."
      aside={
        <AsideList
          heading="What you can do"
          items={[
            ['Compare real fund data', 'NAVs from DSE disclosures and asset managers, each with its source.'],
            ['Practise without risk', 'Investment requests and contributions are simulated. No money moves.'],
            ['Keep your data private', 'Only you and the administrators can see your account details.'],
          ]}
        />
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {message && <Alert>{message}</Alert>}
        <TextInput label="Full name" autoComplete="name" required value={form.fullName} error={errors.fullName} onChange={set('fullName')} />
        <TextInput label="Email" type="email" autoComplete="email" required value={form.email} error={errors.email} onChange={set('email')} />
        <TextInput
          label="Mobile number"
          optional
          type="tel"
          autoComplete="tel"
          placeholder="01712345678"
          value={form.phone}
          error={errors.phone}
          onChange={set('phone')}
        />
        <div>
          <PasswordInput autoComplete="new-password" required value={form.password} error={errors.password} onChange={set('password')} />
          <PasswordRules value={form.password} />
        </div>
        <div>
          <label className="flex items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-note"
              checked={understood}
              onChange={(e) => {
                setUnderstood(e.target.checked);
                setErrors((x) => ({ ...x, understood: undefined }));
              }}
            />
            <span>I understand FundBridge is an academic prototype: investments are simulated and nothing here is financial advice.</span>
          </label>
          {errors.understood && <p className="mt-1 text-sm text-loss">{errors.understood}</p>}
        </div>
        <SubmitButton busy={busy} busyText="Creating your account">
          Create account
        </SubmitButton>
        <p className="text-sm text-muted">
          Already have an account?{' '}
          <Link to="/login" className="link">
            Sign in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
