import { useId, useState } from 'react';
import { Alert, SelectInput, SubmitButton, TextArea, TextInput } from '../../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useFundFilters } from '../../funds/hooks/useFundsQueries';

const EMPTY = {
  name: '',
  tradingCode: '',
  amcName: '',
  category: '',
  fundType: 'OPEN_END',
  riskLevel: '',
  inceptionDate: '',
  faceValue: '10',
  minInvestmentBdt: '',
  expenseRatioPct: '',
  benchmarkName: '',
  aumBdt: '',
  aumAsOf: '',
  objective: '',
  description: '',
  riskDisclosure: '',
  dataProvenance: 'SAMPLE',
  sourceNote: '',
};

const fromFund = (f) =>
  Object.fromEntries(Object.keys(EMPTY).map((k) => [k, f[k] === null || f[k] === undefined ? '' : String(k === 'faceValue' || k.endsWith('Bdt') || k.endsWith('Pct') ? Number(f[k]) : f[k])]));

/** Create or edit a fund. A fund manager's AMC is fixed to their own. */
export default function FundForm({ fund, onSave, saveLabel = 'Save changes' }) {
  const { user, hasRole } = useAuth();
  const admin = hasRole('ADMIN');
  const filters = useFundFilters();
  const catListId = useId();
  const [form, setForm] = useState(() => (fund ? fromFund(fund) : { ...EMPTY, amcName: admin ? '' : user.amcName || '' }));
  const [errors, setErrors] = useState({});
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setResult(null);
    try {
      await onSave(form);
      setResult({ tone: 'success', text: fund ? 'Saved. The change is in the audit log.' : 'Fund created as a draft.' });
    } catch (err) {
      setErrors(err.fieldMap ? err.fieldMap() : {});
      setResult({ tone: 'error', text: err.message });
    } finally {
      setBusy(false);
    }
  };

  const t = (key, label, props = {}) => <TextInput label={label} value={form[key]} error={errors[key]} onChange={set(key)} {...props} />;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8">
      {result && <Alert tone={result.tone}>{result.text}</Alert>}

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-xl">Basics</legend>
        <div className="sm:col-span-2">{t('name', 'Fund name', { required: true })}</div>
        {t('tradingCode', 'DSE trading code', { optional: true, placeholder: 'e.g. GRAMEENS2', hint: 'Only for funds listed on the Dhaka Stock Exchange.' })}
        {t('amcName', 'Asset manager', {
          required: true,
          disabled: !admin,
          hint: admin ? 'Must match the name used on the AMC’s other funds.' : 'Fund managers can add funds only for their own AMC.',
        })}
        <div>
          {t('category', 'Category', { required: true, list: catListId, placeholder: 'e.g. Growth' })}
          <datalist id={catListId}>
            {(filters.data?.categories ?? []).map((c) => (
              <option key={c.value} value={c.value} />
            ))}
          </datalist>
        </div>
        <SelectInput label="Fund type" value={form.fundType} onChange={set('fundType')} options={[['OPEN_END', 'Open-end'], ['CLOSED_END', 'Closed-end (listed)']]} />
        <SelectInput
          label="Risk rating"
          optional
          value={form.riskLevel}
          error={errors.riskLevel}
          onChange={set('riskLevel')}
          options={[['', 'Not disclosed'], ['LOW', 'Low'], ['MODERATE', 'Moderate'], ['HIGH', 'High']]}
        />
        {t('inceptionDate', 'Launch date', { type: 'date', optional: true })}
      </fieldset>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-xl">Costs and size</legend>
        {t('faceValue', 'Face value (Tk per unit)', { inputMode: 'decimal' })}
        {t('minInvestmentBdt', 'Minimum investment (Tk)', { inputMode: 'decimal', optional: true })}
        {t('expenseRatioPct', 'Expense ratio (% a year)', { inputMode: 'decimal', optional: true })}
        {t('benchmarkName', 'Benchmark', { optional: true })}
        {t('aumBdt', 'Net assets (Tk)', { inputMode: 'decimal', optional: true })}
        {t('aumAsOf', 'Net assets as of', { type: 'date', optional: true })}
      </fieldset>

      <fieldset className="grid gap-5">
        <legend className="mb-3 font-display text-xl">Description</legend>
        <TextArea label="Investment objective" optional value={form.objective} error={errors.objective} onChange={set('objective')} />
        <TextArea label="About the fund" optional value={form.description} error={errors.description} onChange={set('description')} />
        <TextArea label="Risks" optional value={form.riskDisclosure} error={errors.riskDisclosure} onChange={set('riskDisclosure')} />
      </fieldset>

      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="mb-3 font-display text-xl">Where the data comes from</legend>
        <SelectInput
          label="Data"
          value={form.dataProvenance}
          onChange={set('dataProvenance')}
          hint="Sample data is labelled “Sample data” everywhere it appears."
          options={[['SAMPLE', 'Sample (made up for a demo)'], ['SOURCED', 'Sourced (from a real document)']]}
        />
        {t('sourceNote', 'Source', {
          optional: form.dataProvenance !== 'SOURCED',
          placeholder: 'e.g. Fact sheet, 30 Nov 2026',
          hint: form.dataProvenance === 'SOURCED' ? 'Required for sourced data: which document, and its date.' : undefined,
        })}
      </fieldset>

      <SubmitButton busy={busy} busyText="Saving" className="btn btn-brass">
        {saveLabel}
      </SubmitButton>
    </form>
  );
}

/** Turns the form's strings into the API body (empty fields become null). */
export function toFundBody(form) {
  const out = {};
  for (const [k, v] of Object.entries(form)) out[k] = v === '' ? null : v;
  out.currency = 'BDT';
  return out;
}
