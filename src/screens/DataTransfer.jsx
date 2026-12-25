import { useMemo, useRef, useState } from 'react';
import { useBook } from '../store';
import { useRouter } from '../router';
import {
  Page,
  T,
  Tap,
  Button,
  Segments,
  Icon,
  Badge,
  card,
  row,
  between,
  center,
  circle,
  bg,
  ink,
  muted,
  blue,
  green,
  red,
} from '../ui';
import { label } from '../money';
import { formatAmount } from '../domain/entryDraft';
import {
  buildEntriesCsv,
  buildLedgerBackupJson,
  candidatesToEntries,
  guessColumnMapping,
  mapCsvRowsToCandidates,
  normalizeStatementTransactions,
  parseCsv,
  parseStatementPdfViaApi,
  validateBackupJson,
} from '../domain/dataTransfer';
import { randomUUID } from '../uuid';

function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsText(file);
  });
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const [, base64 = ''] = dataUrl.split(',');
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Could not read PDF file.'));
    reader.readAsDataURL(file);
  });
}

const selectStyle = {
  width: '100%',
  height: 40,
  borderRadius: 12,
  border: 'none',
  backgroundColor: '#f4f5f7',
  paddingLeft: 10,
  paddingRight: 10,
  fontFamily: "'Geist', sans-serif",
  fontSize: 13,
  color: ink,
};

function CandidateList({ candidates, onToggle, onSelectFresh, onClear }) {
  if (candidates.length === 0) return null;
  const freshCount = candidates.filter((c) => !c.duplicate).length;
  const dupCount = candidates.length - freshCount;
  const selectedCount = candidates.filter((c) => c.selected).length;

  return (
    <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ ...between, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ ...row, gap: 6, flexWrap: 'wrap' }}>
          <T
            size={11}
            font="Semi"
            color={green}
            style={{ backgroundColor: '#e4f3e9', borderRadius: 12, padding: '4px 9px' }}
          >
            {freshCount} new
          </T>
          {dupCount > 0 && (
            <T
              size={11}
              font="Semi"
              color="#965423"
              style={{ backgroundColor: '#fceee1', borderRadius: 12, padding: '4px 9px' }}
            >
              {dupCount} duplicate{dupCount === 1 ? '' : 's'}
            </T>
          )}
        </div>
        <div style={{ ...row, gap: 8 }}>
          <Tap onPress={onSelectFresh}>
            <T size={11} font="Medium" color={blue}>
              New only
            </T>
          </Tap>
          <Tap onPress={onClear}>
            <T size={11} font="Medium" color={muted}>
              Clear ({selectedCount})
            </T>
          </Tap>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 340, overflowY: 'auto' }}>
        {candidates.map((item) => {
          const d = item.draft;
          const isIncome = d.type === 'income';
          return (
            <label
              key={item.key}
              style={{
                ...row,
                gap: 10,
                padding: '10px 10px',
                borderRadius: 16,
                backgroundColor: item.duplicate ? '#faf9f7' : '#f4f5f7',
                opacity: item.duplicate && !item.selected ? 0.72 : 1,
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={item.selected}
                onChange={() => onToggle(item.key)}
                style={{ width: 18, height: 18, accentColor: ink, flexShrink: 0 }}
              />
              <Badge name={isIncome ? 'Income' : d.category} size={32} />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <T size={13} font="Medium" numberOfLines={1}>
                  {d.merchant || d.note || d.category}
                </T>
                <div style={{ ...row, gap: 6, flexWrap: 'wrap' }}>
                  <T size={11} color={muted}>
                    {label(d.date)} · {d.category}
                  </T>
                  {item.duplicate && (
                    <T
                      size={10}
                      font="Semi"
                      color="#965423"
                      style={{ backgroundColor: '#fceee1', borderRadius: 8, padding: '1px 6px' }}
                    >
                      {item.duplicateReason}
                    </T>
                  )}
                </div>
              </div>
              <T
                size={13}
                font="Semi"
                color={isIncome ? green : ink}
                style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}
              >
                {isIncome ? '+' : '−'}
                {formatAmount(d.amountMinor, d.currency)}
              </T>
            </label>
          );
        })}
      </div>
    </div>
  );
}

export default function DataTransfer() {
  const { profile: p, today, importEntries, restoreBackup } = useBook();
  const { push } = useRouter();

  const [tab, setTab] = useState('Import');
  const [importMode, setImportMode] = useState('CSV');

  const mainCurrency = (p.currency || 'INR').toUpperCase();
  const accounts = useMemo(
    () =>
      (p.accounts || [])
        .map((a) => (typeof a === 'string' ? a : a.name))
        .filter(Boolean),
    [p.accounts],
  );
  const defaultAcc = accounts[0] || 'Savings account';
  const [selectedAccount, setSelectedAccount] = useState(defaultAcc);

  // CSV state
  const csvInputRef = useRef(null);
  const [csvFileName, setCsvFileName] = useState('');
  const [csvHeaders, setCsvHeaders] = useState([]);
  const [csvRows, setCsvRows] = useState([]);
  const [mapping, setMapping] = useState(null);
  const [signConvention, setSignConvention] = useState('signed');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [csvError, setCsvError] = useState('');
  const [csvOverrides, setCsvOverrides] = useState({});
  const [importResult, setImportResult] = useState(null);

  // PDF state
  const pdfInputRef = useRef(null);
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const [pdfSummary, setPdfSummary] = useState('');
  const [pdfCandidates, setPdfCandidates] = useState([]);

  // Export & restore state
  const restoreInputRef = useRef(null);
  const [exportNote, setExportNote] = useState('');
  const [restorePreview, setRestorePreview] = useState(null);
  const [restoreError, setRestoreError] = useState('');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [restoreDone, setRestoreDone] = useState('');

  const csvComputed = useMemo(() => {
    if (!csvRows.length || !mapping) return { candidates: [], invalidCount: 0, duplicateCount: 0, freshCount: 0 };
    return mapCsvRowsToCandidates({
      rows: csvRows,
      mapping,
      defaultCurrency: mainCurrency,
      defaultAccount: selectedAccount || defaultAcc,
      existingEntries: p.entries || [],
      knownCategories: p.categories || [],
      signConvention,
    });
  }, [csvRows, mapping, mainCurrency, selectedAccount, defaultAcc, p.entries, p.categories, signConvention]);

  const csvCandidates = useMemo(
    () =>
      csvComputed.candidates.map((c) =>
        Object.hasOwn(csvOverrides, c.key) ? { ...c, selected: csvOverrides[c.key] } : c,
      ),
    [csvComputed.candidates, csvOverrides],
  );

  function loadCsvContent(text, name) {
    setCsvError('');
    setImportResult(null);
    setCsvOverrides({});
    const parsed = parseCsv(text);
    if (!parsed.headers.length || !parsed.rows.length) {
      setCsvHeaders([]);
      setCsvRows([]);
      setMapping(null);
      setCsvError('CSV must include a header row and at least one transaction row.');
      return;
    }
    setCsvFileName(name);
    setCsvHeaders(parsed.headers);
    setCsvRows(parsed.rows);
    setMapping(guessColumnMapping(parsed.headers));
  }

  async function handleCsvFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setCsvError('CSV file is larger than 5 MB.');
      return;
    }
    try {
      const text = await readFileAsText(file);
      loadCsvContent(text, file.name);
    } catch {
      setCsvError('Could not read the selected CSV file.');
    }
  }

  function handleImportCsv() {
    const entries = candidatesToEntries(csvCandidates, {
      makeId: randomUUID,
      mainCurrency,
    });
    if (!entries.length) return;
    const res = importEntries(entries, { source: 'import' });
    setCsvOverrides({});
    setImportResult({ ...res, kind: 'CSV' });
  }

  async function handlePdfFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPdfError('');
    setPdfSummary('');
    setPdfCandidates([]);
    setImportResult(null);

    if (file.type && file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setPdfError('Please choose a PDF bank or card statement.');
      return;
    }
    if (file.size > 5.5 * 1024 * 1024) {
      setPdfError('PDF file must be under 5.5 MB.');
      return;
    }

    setPdfFileName(file.name);
    setPdfLoading(true);
    try {
      const pdfBase64 = await readFileAsBase64(file);
      const apiRes = await parseStatementPdfViaApi({
        pdfBase64,
        today,
        defaultCurrency: mainCurrency,
      });
      if (!apiRes.ok) {
        setPdfError(apiRes.error);
        return;
      }
      const norm = normalizeStatementTransactions(apiRes.transactions, {
        defaultCurrency: mainCurrency,
        defaultAccount: selectedAccount || defaultAcc,
        today,
        existingEntries: p.entries || [],
        knownCategories: p.categories || [],
      });
      setPdfSummary(apiRes.statementSummary);
      setPdfCandidates(norm.candidates);
      if (norm.candidates.length === 0) {
        setPdfError('No transaction rows were detected in that PDF.');
      }
    } catch {
      setPdfError('Could not process that PDF file.');
    } finally {
      setPdfLoading(false);
    }
  }

  function handleImportPdf() {
    const entries = candidatesToEntries(pdfCandidates, {
      makeId: randomUUID,
      mainCurrency,
    });
    if (!entries.length) return;
    const res = importEntries(entries, { source: 'bank' });
    setImportResult({ ...res, kind: 'PDF' });
    setPdfCandidates([]);
    setPdfSummary('');
  }

  function handleExportCsv() {
    const csv = buildEntriesCsv(p.entries || [], mainCurrency);
    const filename = `honeypot-${today}.csv`;
    downloadTextFile(filename, csv, 'text/csv;charset=utf-8');
    setExportNote(`Downloaded ${filename} (${p.entries.length} entries).`);
  }

  function handleExportJson() {
    const json = buildLedgerBackupJson(p);
    const filename = `honeypot-backup-${today}.json`;
    downloadTextFile(filename, json, 'application/json;charset=utf-8');
    setExportNote(`Downloaded ${filename}.`);
  }

  async function handleRestoreFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    setRestoreError('');
    setRestoreDone('');
    setConfirmReplace(false);
    setRestorePreview(null);
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setRestoreError('Backup file is larger than 15 MB.');
      return;
    }
    try {
      const text = await readFileAsText(file);
      const checked = validateBackupJson(text);
      if (!checked.ok) {
        setRestoreError(checked.error);
        return;
      }
      setRestorePreview({ fileName: file.name, ledger: checked.ledger, summary: checked.summary });
    } catch {
      setRestoreError('Could not read the backup file.');
    }
  }

  function runRestore(mode) {
    if (!restorePreview) return;
    const res = restoreBackup(restorePreview.ledger, mode);
    setRestoreDone(
      mode === 'replace'
        ? `Replaced ledger with ${res.added} entries.`
        : `Merged ${res.added} new entries${res.skipped ? `, skipped ${res.skipped} duplicates` : ''}.`,
    );
    setRestorePreview(null);
    setConfirmReplace(false);
  }

  const csvSelectedCount = csvCandidates.filter((c) => c.selected).length;
  const pdfSelectedCount = pdfCandidates.filter((c) => c.selected).length;

  const mappingFields = [
    ['date', 'Date'],
    ['merchant', 'Merchant / description'],
    ['amount', 'Amount (single col)'],
    ['debit', 'Debit / spent'],
    ['credit', 'Credit / income'],
    ['category', 'Category'],
    ['currency', 'Currency'],
    ['account', 'Account'],
    ['type', 'Type (Dr/Cr)'],
  ];

  return (
    <Page title="Import & export" detail>
      <Segments options={['Import', 'Export']} value={tab} onChange={setTab} />

      {tab === 'Import' ? (
        <>
          <Segments
            options={['CSV', 'PDF statement']}
            value={importMode}
            onChange={(val) => {
              setImportMode(val);
              setImportResult(null);
            }}
          />

          {importResult && (
            <div style={{ ...card, backgroundColor: '#e4f3e9', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <T size={14} font="Semi" color={green}>
                {importResult.kind} import complete · {importResult.added} added
                {importResult.skipped ? `, ${importResult.skipped} duplicates skipped` : ''}
              </T>
              <Button style={{ height: 42 }} onPress={() => push('/history')}>
                View History
              </Button>
            </div>
          )}

          {accounts.length > 0 && (
            <div style={{ ...card, padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
              <T size={12} color={muted}>
                Default account for imported rows
              </T>
              <select
                aria-label="Default account for imported rows"
                value={selectedAccount}
                onChange={(e) => setSelectedAccount(e.target.value)}
                style={selectStyle}
              >
                {accounts.map((acc) => (
                  <option key={acc} value={acc}>
                    {acc}
                  </option>
                ))}
              </select>
            </div>
          )}

          {importMode === 'CSV' ? (
            <>
              <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ ...row, gap: 10 }}>
                  <div style={circle(40, bg)}>
                    <Icon name="Upload" size={18} color={ink} />
                  </div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <T font="Semi" size={15}>
                      Import CSV file
                    </T>
                    <T size={12} color={muted}>
                      {csvFileName || 'Map columns & automatically skip duplicates.'}
                    </T>
                  </div>
                </div>

                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  aria-label="Choose CSV file"
                  onChange={handleCsvFile}
                  style={{ display: 'none' }}
                />

                <div style={{ ...row, gap: 8 }}>
                  <Button style={{ flex: 1, height: 46 }} onPress={() => csvInputRef.current?.click()}>
                    {csvRows.length ? 'Choose another CSV' : 'Choose CSV file'}
                  </Button>
                  <Button
                    light
                    style={{ width: 'auto', height: 46, paddingLeft: 16, paddingRight: 16 }}
                    onPress={() => setPasteOpen((v) => !v)}
                  >
                    {pasteOpen ? 'Hide' : 'Paste'}
                  </Button>
                </div>

                {pasteOpen && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <textarea
                      aria-label="Paste CSV text"
                      rows={5}
                      placeholder={'Date,Description,Amount\n2026-12-20,Coffee,-180'}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      style={{
                        width: '100%',
                        borderRadius: 14,
                        border: 'none',
                        backgroundColor: '#f4f5f7',
                        padding: 12,
                        fontFamily: "'Geist', sans-serif",
                        fontSize: 13,
                        color: ink,
                        resize: 'vertical',
                      }}
                    />
                    <Button
                      light
                      style={{ height: 42 }}
                      disabled={!pasteText.trim()}
                      onPress={() => {
                        loadCsvContent(pasteText, 'Pasted CSV');
                        setPasteOpen(false);
                      }}
                    >
                      Preview pasted rows
                    </Button>
                  </div>
                )}

                {csvError && (
                  <T size={12} color={red}>
                    {csvError}
                  </T>
                )}
              </div>

              {csvHeaders.length > 0 && mapping && (
                <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={between}>
                    <T font="Semi" size={14}>
                      Column mapping
                    </T>
                    <T size={11} color={muted}>
                      {csvRows.length} rows
                      {csvComputed.invalidCount > 0 ? ` · ${csvComputed.invalidCount} skipped` : ''}
                    </T>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {mappingFields.map(([key, fieldLabel]) => (
                      <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <T size={11} color={muted}>
                          {fieldLabel}
                        </T>
                        <select
                          aria-label={`Map ${fieldLabel}`}
                          value={mapping[key] ?? -1}
                          onChange={(e) => {
                            const nextIdx = Number(e.target.value);
                            setCsvOverrides({});
                            setMapping((prev) => ({ ...prev, [key]: nextIdx }));
                          }}
                          style={selectStyle}
                        >
                          <option value={-1}>— Not mapped —</option>
                          {csvHeaders.map((header, idx) => (
                            <option key={`${header}-${idx}`} value={idx}>
                              {header}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  {mapping.debit < 0 && mapping.credit < 0 && mapping.amount >= 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                      <T size={11} color={muted}>
                        Amount sign convention
                      </T>
                      <Segments
                        options={['− is expense', '+ is expense']}
                        value={signConvention === 'signed' ? '− is expense' : '+ is expense'}
                        onChange={(val) => {
                          setCsvOverrides({});
                          setSignConvention(val === '− is expense' ? 'signed' : 'expense_positive');
                        }}
                      />
                    </div>
                  )}
                </div>
              )}

              <CandidateList
                candidates={csvCandidates}
                onToggle={(key) => {
                  const target = csvCandidates.find((c) => c.key === key);
                  if (!target) return;
                  setCsvOverrides((prev) => ({ ...prev, [key]: !target.selected }));
                }}
                onSelectFresh={() => {
                  const next = {};
                  for (const c of csvComputed.candidates) next[c.key] = !c.duplicate;
                  setCsvOverrides(next);
                }}
                onClear={() => {
                  const next = {};
                  for (const c of csvComputed.candidates) next[c.key] = false;
                  setCsvOverrides(next);
                }}
              />

              {csvCandidates.length > 0 && (
                <Button disabled={csvSelectedCount === 0} onPress={handleImportCsv}>
                  Import {csvSelectedCount} {csvSelectedCount === 1 ? 'entry' : 'entries'}
                </Button>
              )}
            </>
          ) : (
            <>
              <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ ...row, gap: 10 }}>
                  <div style={circle(40, '#eff1fd')}>
                    <Icon name="Spark" size={18} color={blue} />
                  </div>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <T font="Semi" size={15}>
                      AI PDF statement import
                    </T>
                    <T size={12} color={muted}>
                      {pdfFileName || 'Extract transactions from bank or card PDFs.'}
                    </T>
                  </div>
                </div>

                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  aria-label="Choose PDF statement"
                  onChange={handlePdfFile}
                  style={{ display: 'none' }}
                />

                <Button
                  disabled={pdfLoading}
                  onPress={() => pdfInputRef.current?.click()}
                >
                  {pdfLoading ? 'Reading statement…' : 'Choose PDF statement'}
                </Button>

                {pdfLoading && (
                  <div style={{ ...center, padding: 8 }}>
                    <T size={12} color={muted}>
                      Extracting dates, merchants, amounts, and categories…
                    </T>
                  </div>
                )}

                {pdfSummary && (
                  <T
                    size={12}
                    color={ink}
                    style={{ backgroundColor: '#f4f5f7', borderRadius: 12, padding: '8px 12px' }}
                  >
                    {pdfSummary}
                  </T>
                )}

                {pdfError && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <T size={12} color={red}>
                      {pdfError}
                    </T>
                    <Button light style={{ height: 40 }} onPress={() => setImportMode('CSV')}>
                      Switch to CSV import
                    </Button>
                  </div>
                )}
              </div>

              <CandidateList
                candidates={pdfCandidates}
                onToggle={(key) =>
                  setPdfCandidates((prev) =>
                    prev.map((c) => (c.key === key ? { ...c, selected: !c.selected } : c)),
                  )
                }
                onSelectFresh={() =>
                  setPdfCandidates((prev) => prev.map((c) => ({ ...c, selected: !c.duplicate })))
                }
                onClear={() =>
                  setPdfCandidates((prev) => prev.map((c) => ({ ...c, selected: false })))
                }
              />

              {pdfCandidates.length > 0 && (
                <Button disabled={pdfSelectedCount === 0} onPress={handleImportPdf}>
                  Import {pdfSelectedCount} {pdfSelectedCount === 1 ? 'entry' : 'entries'}
                </Button>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ ...row, gap: 10 }}>
              <div style={circle(40, bg)}>
                <Icon name="Download" size={18} color={ink} />
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <T font="Semi" size={15}>
                  Export CSV
                </T>
                <T size={12} color={muted}>
                  {p.entries.length} entries · spreadsheet-safe formatting
                </T>
              </div>
            </div>
            <Button onPress={handleExportCsv}>Download entries CSV</Button>
          </div>

          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ ...row, gap: 10 }}>
              <div style={circle(40, '#eff1fd')}>
                <Icon name="Case" size={18} color={blue} />
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <T font="Semi" size={15}>
                  Full JSON backup
                </T>
                <T size={12} color={muted}>
                  Entries, accounts, categories, transfers, bills, debts & goal
                </T>
              </div>
            </div>
            <div style={{ ...row, gap: 8, flexWrap: 'wrap' }}>
              {[
                `${p.entries.length} entries`,
                `${(p.accounts || []).length} accounts`,
                `${(p.recurringRules || []).length + (p.bills || []).length} bills`,
                `${(p.debts || []).length} debts`,
              ].map((statText) => (
                <T
                  key={statText}
                  size={11}
                  font="Medium"
                  color={muted}
                  style={{ backgroundColor: '#f4f5f7', borderRadius: 10, padding: '4px 9px' }}
                >
                  {statText}
                </T>
              ))}
            </div>
            <Button light onPress={handleExportJson}>
              Download JSON backup
            </Button>
            {exportNote && (
              <T size={12} color={green}>
                {exportNote}
              </T>
            )}
          </div>

          <div style={{ ...card, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ ...row, gap: 10 }}>
              <div style={circle(40, bg)}>
                <Icon name="Upload" size={18} color={ink} />
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <T font="Semi" size={15}>
                  Restore JSON backup
                </T>
                <T size={12} color={muted}>
                  Validate before merging or replacing this ledger
                </T>
              </div>
            </div>

            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Choose JSON backup file"
              onChange={handleRestoreFile}
              style={{ display: 'none' }}
            />

            <Button light onPress={() => restoreInputRef.current?.click()}>
              Choose backup JSON
            </Button>

            {restoreError && (
              <T size={12} color={red}>
                {restoreError}
              </T>
            )}

            {restoreDone && (
              <T size={12} font="Semi" color={green}>
                {restoreDone}
              </T>
            )}

            {restorePreview && (
              <div
                style={{
                  backgroundColor: '#f4f5f7',
                  borderRadius: 18,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <T size={13} font="Semi">
                    {restorePreview.fileName}
                  </T>
                  <T size={12} color={muted}>
                    {restorePreview.summary.name} · {restorePreview.summary.currency} ·{' '}
                    {restorePreview.summary.entries} entries, {restorePreview.summary.accounts} accounts
                    {restorePreview.summary.exportedAt
                      ? ` · ${restorePreview.summary.exportedAt.slice(0, 10)}`
                      : ''}
                  </T>
                </div>

                <Button style={{ height: 46 }} onPress={() => runRestore('merge')}>
                  Merge (skip duplicates)
                </Button>

                {confirmReplace ? (
                  <div style={{ ...row, gap: 8 }}>
                    <Button light style={{ flex: 1, height: 42 }} onPress={() => setConfirmReplace(false)}>
                      Cancel
                    </Button>
                    <Button
                      style={{ flex: 1, height: 42, backgroundColor: red }}
                      onPress={() => runRestore('replace')}
                    >
                      Confirm replace
                    </Button>
                  </div>
                ) : (
                  <Button light style={{ height: 42 }} onPress={() => setConfirmReplace(true)}>
                    Replace ledger
                  </Button>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </Page>
  );
}
