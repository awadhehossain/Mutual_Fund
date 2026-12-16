import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, SelectInput, Spinner, StatusBadge, SubmitButton, TextInput, formatDateTime } from '../../../components/ui';
import { apiDownload } from '../../../lib/apiClient';
import { DOC_TYPE_LABEL, formatDate, formatFileSize, formatNav, formatPct } from '../../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { getDocuments, getDividends, getNavHistory } from '../../funds/api/fundsApi';
import * as api from '../manageApi';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });

function useResult() {
  const [result, setResult] = useState(null);
  return [result, setResult, (err) => setResult({ tone: 'error', text: err.message, fields: err.fieldMap ? err.fieldMap() : {} })];
}

function Panel({ title, children, intro }) {
  return (
    <section className="cert p-5 sm:p-6">
      <h3 className="text-xl">{title}</h3>
      {intro && <p className="mt-1 text-sm text-muted">{intro}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

// ---------- NAV ----------

export function NavTab({ fund }) {
  const { hasRole } = useAuth();
  const admin = hasRole('ADMIN');
  const qc = useQueryClient();
  const fileRef = useRef(null);
  const [form, setForm] = useState({ navDate: today(), navValue: '', navAtCost: '', source: '' });
  const [mode, setMode] = useState('insert');
  const [result, setResult, fail] = useResult();
  const [importReport, setImportReport] = useState(null);
  const subs = useQuery({ queryKey: ['manage-subs', fund.id], queryFn: () => api.fundSubmissions(fund.id) });
  const navs = useQuery({ queryKey: ['fund-nav', fund.id, 'ALL'], queryFn: () => getNavHistory(fund.id, 'ALL').then((r) => r.data) });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['manage-subs', fund.id] });
    qc.invalidateQueries({ queryKey: ['fund-nav', fund.id] });
    qc.invalidateQueries({ queryKey: ['manage-fund', fund.id] });
    qc.invalidateQueries({ queryKey: ['manage-funds'] });
  };
  const added = (r) => {
    refresh();
    setResult({ tone: 'success', text: r.status === 'PENDING' ? r.message : `Saved: ${r.received} NAV value${r.received === 1 ? '' : 's'} published.` });
    setForm((f) => ({ ...f, navValue: '', navAtCost: '' }));
  };
  const add = useMutation({
    mutationFn: () => api.addNav(fund.id, [{ ...form, navAtCost: form.navAtCost || null, source: form.source || null, dataProvenance: fund.dataProvenance }], mode),
    onSuccess: added,
    onError: fail,
  });
  const importCsv = useMutation({
    mutationFn: (file) => api.importNavCsv(fund.id, file, mode),
    onSuccess: (r) => {
      refresh();
      setImportReport(r);
      if (fileRef.current) fileRef.current.value = '';
    },
    onError: fail,
  });
  const del = useMutation({ mutationFn: (navId) => api.deleteNav(fund.id, navId), onSuccess: refresh, onError: fail });
  const fieldErr = result?.fields || {};
  const rowErr = (k) => fieldErr[k] || fieldErr[`0.${k}`];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel
        title="Add a NAV"
        intro={admin ? 'As an administrator, your NAV is published at once and recorded in the audit log.' : 'Your NAV goes to an administrator for review. It appears on the fund page once approved.'}
      >
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setResult(null);
            add.mutate();
          }}
        >
          {result && <Alert tone={result.tone}>{result.text}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="NAV date" type="date" max={today()} value={form.navDate} error={rowErr('navDate')} onChange={(e) => setForm({ ...form, navDate: e.target.value })} />
            <TextInput label="NAV at market (Tk)" inputMode="decimal" placeholder="10.25" value={form.navValue} error={rowErr('navValue')} onChange={(e) => setForm({ ...form, navValue: e.target.value })} />
            <TextInput label="NAV at cost (Tk)" optional inputMode="decimal" value={form.navAtCost} error={rowErr('navAtCost')} onChange={(e) => setForm({ ...form, navAtCost: e.target.value })} />
            <TextInput label="Source" optional placeholder="e.g. Weekly NAV notice, 8 Dec" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-note" checked={mode === 'upsert'} onChange={(e) => setMode(e.target.checked ? 'upsert' : 'insert')} />
            This corrects a NAV that is already published for the same date
          </label>
          <SubmitButton busy={add.isPending} busyText="Sending" className="btn btn-brass">
            {admin ? 'Publish NAV' : 'Send NAV for review'}
          </SubmitButton>
        </form>

        <div className="mt-6 border-t border-line pt-5">
          <h4 className="font-sans text-sm font-semibold">Or upload a CSV file</h4>
          <p className="mt-1 text-xs text-muted">
            Columns: <code>navDate,navValue,navAtCost</code> (the third is optional), one row per date, e.g. <code>2026-12-08,10.25,10.00</code>.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="mt-3 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-note file:px-3 file:py-2 file:font-semibold file:text-paper"
            onChange={(e) => e.target.files[0] && importCsv.mutate(e.target.files[0])}
          />
          {importCsv.isPending && (
            <p className="mt-2 flex items-center gap-2 text-sm text-muted">
              <Spinner /> Reading the file
            </p>
          )}
          {importReport && (
            <Alert tone={importReport.acceptedCount ? 'success' : 'error'} className="mt-3">
              {importReport.acceptedCount} row{importReport.acceptedCount === 1 ? '' : 's'} {importReport.status === 'PENDING' ? 'sent for review' : 'published'},{' '}
              {importReport.rejectedCount} rejected.
              {importReport.rejected.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-xs">
                  {importReport.rejected.slice(0, 8).map((r) => (
                    <li key={r.line}>
                      Line {r.line}: {r.reason}
                    </li>
                  ))}
                </ul>
              )}
            </Alert>
          )}
        </div>
      </Panel>

      <div className="space-y-6">
        <Panel title="Your submissions" intro="NAVs sent for review and the administrator's decision.">
          {subs.isLoading ? (
            <Spinner />
          ) : subs.data?.length ? (
            <ul className="max-h-80 divide-y divide-line/70 overflow-y-auto text-sm">
              {subs.data.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="num w-24 font-semibold">{formatDate(s.navDate)}</span>
                  <span className="num">Tk {formatNav(s.navValue)}</span>
                  <StatusBadge status={s.status} />
                  {s.reviewNote && <span className="w-full text-xs text-muted">Note: {s.reviewNote}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Nothing submitted yet.</p>
          )}
        </Panel>
        <Panel title="Published NAVs" intro={admin ? 'Live on the fund page. Administrators can delete a wrong one.' : 'Live on the fund page. To change one, send a correction for the same date.'}>
          {navs.isLoading ? (
            <Spinner />
          ) : navs.data?.points?.length ? (
            <ul className="max-h-80 divide-y divide-line/70 overflow-y-auto text-sm">
              {[...navs.data.points].reverse().map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <span className="num w-24 font-semibold">{formatDate(p.navDate)}</span>
                  <span className="num">Tk {formatNav(p.navValue)}</span>
                  <span className="truncate text-xs text-muted">{p.source}</span>
                  {admin && (
                    <button
                      type="button"
                      className="ml-auto text-xs font-semibold text-loss hover:underline"
                      disabled={del.isPending}
                      onClick={() => window.confirm(`Delete the NAV for ${formatDate(p.navDate)}? This is recorded in the audit log.`) && del.mutate(p.id)}
                    >
                      Delete
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No NAV is published yet.</p>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ---------- documents ----------

export function DocumentsTab({ fund }) {
  const qc = useQueryClient();
  const fileRef = useRef(null);
  const [form, setForm] = useState({ title: '', docType: 'FACT_SHEET', publishedDate: '', dataProvenance: fund.dataProvenance });
  const [file, setFile] = useState(null);
  const [result, setResult, fail] = useResult();
  const docs = useQuery({ queryKey: ['fund-documents', fund.id], queryFn: () => getDocuments(fund.id).then((r) => r.data) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['fund-documents', fund.id] });
    qc.invalidateQueries({ queryKey: ['manage-fund', fund.id] });
  };
  const upload = useMutation({
    mutationFn: () => api.uploadDocument(fund.id, { ...form, file }),
    onSuccess: () => {
      refresh();
      setResult({ tone: 'success', text: 'Uploaded. It is listed on the fund page.' });
      setForm((f) => ({ ...f, title: '' }));
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
    },
    onError: fail,
  });
  const del = useMutation({ mutationFn: (docId) => api.deleteDocument(fund.id, docId), onSuccess: refresh, onError: fail });
  const fieldErr = result?.fields || {};

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Upload a document" intro="PDF only, up to 10 MB. The file's content is checked, not just its name.">
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setResult(null);
            if (!file) {
              setResult({ tone: 'error', text: 'Choose a PDF file first.' });
              return;
            }
            upload.mutate();
          }}
        >
          {result && <Alert tone={result.tone}>{result.text}</Alert>}
          <TextInput label="Title" value={form.title} error={fieldErr.title} placeholder="e.g. Fact sheet, November 2026" onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectInput label="Type" value={form.docType} onChange={(e) => setForm({ ...form, docType: e.target.value })} options={Object.entries(DOC_TYPE_LABEL)} />
            <TextInput label="Published on" optional type="date" max={today()} value={form.publishedDate} error={fieldErr.publishedDate} onChange={(e) => setForm({ ...form, publishedDate: e.target.value })} />
          </div>
          <div>
            <span className="text-sm font-semibold">PDF file</span>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              className="mt-1.5 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-note file:px-3 file:py-2 file:font-semibold file:text-paper"
              onChange={(e) => setFile(e.target.files[0] || null)}
            />
          </div>
          <SubmitButton busy={upload.isPending} busyText="Uploading" className="btn btn-brass">
            Upload
          </SubmitButton>
        </form>
      </Panel>
      <Panel title="Documents on the fund page">
        {docs.isLoading ? (
          <Spinner />
        ) : docs.data?.length ? (
          <ul className="divide-y divide-line/70 text-sm">
            {docs.data.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{d.title}</span>
                  <span className="block text-xs text-muted">
                    {DOC_TYPE_LABEL[d.docType]}, {formatFileSize(d.sizeBytes)}
                    {d.dataProvenance === 'SAMPLE' ? ', sample' : ''}
                  </span>
                </span>
                <button type="button" className="text-xs font-semibold text-note hover:underline" onClick={() => apiDownload(d.downloadUrl.replace(/^\/api/, ''), undefined, d.originalFileName)}>
                  Download
                </button>
                <button
                  type="button"
                  className="text-xs font-semibold text-loss hover:underline"
                  onClick={() => window.confirm(`Delete “${d.title}”? This is recorded in the audit log.`) && del.mutate(d.id)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No documents yet.</p>
        )}
      </Panel>
    </div>
  );
}

// ---------- dividends ----------

export function DividendsTab({ fund }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ financialYear: '', ratePct: '', kind: 'CASH', recordDate: '', note: '', source: '', sourceUrl: '' });
  const [result, setResult, fail] = useResult();
  const divs = useQuery({ queryKey: ['fund-dividends', fund.id], queryFn: () => getDividends(fund.id).then((r) => r.data) });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['fund-dividends', fund.id] });
    qc.invalidateQueries({ queryKey: ['manage-fund', fund.id] });
  };
  const add = useMutation({
    mutationFn: () => api.addDividend(fund.id, form),
    onSuccess: () => {
      refresh();
      setResult({ tone: 'success', text: 'Dividend added.' });
      setForm({ financialYear: '', ratePct: '', kind: 'CASH', recordDate: '', note: '', source: '', sourceUrl: '' });
    },
    onError: fail,
  });
  const del = useMutation({ mutationFn: (id) => api.deleteDividend(fund.id, id), onSuccess: refresh, onError: fail });
  const fieldErr = result?.fields || {};
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel title="Add a declared dividend" intro="As the fund declared it: a rate (per cent of face value) for a financial year.">
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setResult(null);
            add.mutate();
          }}
        >
          {result && <Alert tone={result.tone}>{result.text}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Financial year" placeholder="2025-26" value={form.financialYear} error={fieldErr.financialYear} onChange={set('financialYear')} />
            <TextInput label="Rate (%)" inputMode="decimal" placeholder="9" value={form.ratePct} error={fieldErr.ratePct} onChange={set('ratePct')} />
            <SelectInput label="Paid as" value={form.kind} onChange={set('kind')} options={[['CASH', 'Cash'], ['REINVESTMENT', 'Reinvested units'], ['NOT_STATED', 'Not stated']]} />
            <TextInput label="Record date" optional type="date" max={today()} value={form.recordDate} error={fieldErr.recordDate} onChange={set('recordDate')} />
          </div>
          <TextInput
            label="Source"
            optional={fund.dataProvenance !== 'SOURCED'}
            placeholder="e.g. DSE news, 12 Oct 2026"
            value={form.source}
            error={fieldErr.source}
            onChange={set('source')}
          />
          <TextInput label="Link to the source" optional type="url" placeholder="https://" value={form.sourceUrl} error={fieldErr.sourceUrl} onChange={set('sourceUrl')} />
          <SubmitButton busy={add.isPending} busyText="Saving" className="btn btn-brass">
            Add dividend
          </SubmitButton>
        </form>
      </Panel>
      <Panel title="Recorded dividends">
        {divs.isLoading ? (
          <Spinner />
        ) : divs.data?.length ? (
          <ul className="divide-y divide-line/70 text-sm">
            {divs.data.map((d) => (
              <li key={d.id} className="flex items-center gap-3 py-2.5">
                <span className="w-20 font-semibold">{d.financialYear}</span>
                <span className="num">{Number(d.ratePct) === 0 ? 'None' : formatPct(d.ratePct, { sign: false })}</span>
                <span className="truncate text-xs text-muted">{d.source}</span>
                <button
                  type="button"
                  className="ml-auto text-xs font-semibold text-loss hover:underline"
                  onClick={() => window.confirm(`Delete the ${d.financialYear} dividend?`) && del.mutate(d.id)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No dividends recorded.</p>
        )}
      </Panel>
    </div>
  );
}

export { formatDateTime };
