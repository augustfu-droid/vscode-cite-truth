'use strict';

const crypto = require('node:crypto');
const vscode = require('vscode');
const {
  parseBibtexWithLines,
  parsePlainTextCitation,
  verifyBatch,
} = require('./core/verifier');

let diagnosticCollection;
let statusBarItem;
let dashboardPanel;
let lastResults = [];

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function updateStatusBarVisibility() {
  if (!statusBarItem) return;
  const ed = vscode.window.activeTextEditor;
  const isAcademic =
    ed &&
    (ed.document.languageId === 'bibtex' ||
      ed.document.languageId === 'latex' ||
      /\.(bib|tex)$/i.test(ed.document.fileName));
  if (isAcademic) {
    statusBarItem.text = '$(book) CiteTruth: Verify .bib';
    statusBarItem.tooltip = 'Verify BibTeX citations against Crossref, OpenAlex & arXiv';
    statusBarItem.show();
  } else {
    statusBarItem.hide();
  }
}

function applyDiagnostics(doc, results) {
  if (!doc || !diagnosticCollection) return;
  const diags = [];
  for (const r of results) {
    if (r.verdict === 'VERIFIED') continue;
    const lineIdx = Math.min(Math.max(0, r.entry.line || 0), Math.max(0, doc.lineCount - 1));
    const range = doc.lineAt(lineIdx).range;
    const severity =
      r.verdict === 'SUSPECTED_HALLUCINATION'
        ? vscode.DiagnosticSeverity.Error
        : vscode.DiagnosticSeverity.Warning;
    const msg =
      r.verdict === 'SUSPECTED_HALLUCINATION'
        ? `[CiteTruth] Suspected hallucinated citation "${r.entry.key}": not found in Crossref, OpenAlex, or arXiv.`
        : `[CiteTruth] Citation mismatch in "${r.entry.key}": ${r.diffs.join('; ')}`;
    const diag = new vscode.Diagnostic(range, msg, severity);
    diag.source = 'CiteTruth';
    diag.code = r.verdict;
    diags.push(diag);
  }
  diagnosticCollection.set(doc.uri, diags);
}

function buildFixedBibText(results) {
  return results
    .filter((r) => r.fixedBibtex)
    .map((r) => r.fixedBibtex)
    .join('\n\n');
}

function renderDashboardHtml(results, titleLabel = 'CiteTruth Verification Report') {
  const nonce = crypto.randomBytes(16).toString('hex');
  const verified = results.filter((r) => r.verdict === 'VERIFIED').length;
  const mismatch = results.filter((r) => r.verdict === 'MISMATCH').length;
  const hallucinated = results.filter((r) => r.verdict === 'SUSPECTED_HALLUCINATION').length;

  const rows = results.length
    ? results
        .map((r, idx) => {
          const badgeClass =
            r.verdict === 'VERIFIED'
              ? 'badge-green'
              : r.verdict === 'MISMATCH'
                ? 'badge-yellow'
                : 'badge-red';
          const citeCount = r.match && typeof r.match.citations === 'number' ? `${r.match.citations.toLocaleString()} cites` : '';
          const link = r.match?.url
            ? `<a href="${escapeHtml(r.match.url)}">${escapeHtml(r.match.source)}</a>`
            : '—';
          const diffHtml = r.diffs.length
            ? `<div class="diffs">${r.diffs.map((d) => escapeHtml(d)).join('<br/>')}</div>`
            : '<span class="ok">Exact match</span>';
          const copyBtn = r.fixedBibtex
            ? `<button class="mini" data-copy-idx="${idx}">Copy .bib</button>`
            : '';
          return `<tr>
            <td><strong>${escapeHtml(r.entry.key)}</strong><div class="sub">${escapeHtml(r.entry.title || '(no title)')}</div></td>
            <td><span class="badge ${badgeClass}">${escapeHtml(r.verdict)}</span></td>
            <td>${link}<div class="sub">${escapeHtml(citeCount)}</div></td>
            <td>${diffHtml}</td>
            <td>${copyBtn}</td>
          </tr>`;
        })
        .join('')
    : '<tr><td colspan="5" class="empty">No citations verified yet.</td></tr>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(titleLabel)}</title>
<style>
  body { font-family: var(--vscode-font-family, system-ui, sans-serif); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 18px 22px; line-height: 1.5; }
  h1 { font-size: 20px; margin: 0 0 6px; }
  .subtitle { opacity: 0.78; margin: 0 0 16px; font-size: 13px; }
  .actions { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 18px; }
  button { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 7px 14px; border-radius: 5px; cursor: pointer; font-weight: 600; }
  button:hover { background: var(--vscode-button-hoverBackground); }
  button.secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  button.mini { padding: 4px 8px; font-size: 11px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 20px; }
  .card { background: var(--vscode-editorWidget-background); border: 1px solid var(--vscode-widget-border, rgba(128,128,128,0.25)); border-radius: 8px; padding: 12px 14px; }
  .card .k { font-size: 11px; text-transform: uppercase; opacity: 0.72; }
  .card .v { font-size: 22px; font-weight: 700; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid rgba(128,128,128,0.2); vertical-align: top; }
  .sub { font-size: 11px; opacity: 0.72; margin-top: 2px; }
  .badge { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 11px; font-weight: 700; }
  .badge-green { background: rgba(16,185,129,0.18); color: #10b981; }
  .badge-yellow { background: rgba(245,158,11,0.2); color: #f59e0b; }
  .badge-red { background: rgba(239,68,68,0.2); color: #ef4444; }
  .diffs { font-size: 12px; color: #f59e0b; }
  .ok { color: #10b981; font-size: 12px; }
  .empty { opacity: 0.7; font-style: italic; }
  .footer { margin-top: 24px; padding-top: 12px; border-top: 1px solid rgba(128,128,128,0.2); font-size: 12px; opacity: 0.8; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
  a { color: var(--vscode-textLink-foreground); text-decoration: none; }
</style>
</head>
<body>
  <h1>${escapeHtml(titleLabel)}</h1>
  <p class="subtitle">Verified directly against official Crossref, OpenAlex &amp; arXiv APIs · Zero telemetry</p>

  <div class="actions">
    <button id="btnExport">Open Auto-Fixed .bib</button>
    <button id="btnCopyAll" class="secondary">Copy All Fixed BibTeX</button>
  </div>

  <div class="cards">
    <div class="card"><div class="k">Total Checked</div><div class="v">${results.length}</div></div>
    <div class="card"><div class="k">Verified</div><div class="v">${verified}</div></div>
    <div class="card"><div class="k">Mismatch</div><div class="v">${mismatch}</div></div>
    <div class="card"><div class="k">Suspected Fake</div><div class="v">${hallucinated}</div></div>
  </div>

  <table>
    <thead><tr><th>Entry</th><th>Verdict</th><th>Source</th><th>Details</th><th>Fix</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>

  <div class="footer">
    <span>CLI &amp; MCP Server: <code>npx cite-truth</code></span>
    <span>Free Web App: <a href="https://kestreldevtools.site/cite.html">kestreldevtools.site/cite.html</a> · <a href="https://kestreldevtools.site/">Kestrel DevTools</a></span>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.getElementById('btnExport').addEventListener('click', () => vscode.postMessage({ type: 'exportFixed' }));
    document.getElementById('btnCopyAll').addEventListener('click', () => vscode.postMessage({ type: 'copyAll' }));
    document.querySelectorAll('[data-copy-idx]').forEach((btn) => {
      btn.addEventListener('click', () => vscode.postMessage({ type: 'copyOne', idx: Number(btn.getAttribute('data-copy-idx')) }));
    });
  </script>
</body>
</html>`;
}

function showDashboard(results, titleLabel) {
  lastResults = results;
  if (!dashboardPanel) {
    dashboardPanel = vscode.window.createWebviewPanel(
      'citeTruthReport',
      'CiteTruth Verification',
      vscode.ViewColumn.Beside,
      { enableScripts: true }
    );
    dashboardPanel.onDidDispose(() => {
      dashboardPanel = undefined;
    });
    dashboardPanel.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'exportFixed') {
        await openFixedBibEditor();
      } else if (msg.type === 'copyAll') {
        const text = buildFixedBibText(lastResults);
        if (!text) {
          vscode.window.showInformationMessage('CiteTruth: no verified/corrected entries available to copy.');
          return;
        }
        await vscode.env.clipboard.writeText(text);
        vscode.window.showInformationMessage('CiteTruth: copied auto-fixed BibTeX to clipboard.');
      } else if (msg.type === 'copyOne' && lastResults[msg.idx]?.fixedBibtex) {
        await vscode.env.clipboard.writeText(lastResults[msg.idx].fixedBibtex);
        vscode.window.showInformationMessage(`CiteTruth: copied fixed BibTeX for "${lastResults[msg.idx].entry.key}".`);
      }
    });
  } else {
    dashboardPanel.reveal(vscode.ViewColumn.Beside);
  }
  dashboardPanel.webview.html = renderDashboardHtml(results, titleLabel);
}

async function openFixedBibEditor() {
  const fixed = buildFixedBibText(lastResults);
  if (!fixed) {
    vscode.window.showInformationMessage('CiteTruth: run a verification first to generate auto-fixed BibTeX.');
    return;
  }
  const doc = await vscode.workspace.openTextDocument({ content: fixed, language: 'bibtex' });
  await vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
}

async function verifyActiveBib() {
  const ed = vscode.window.activeTextEditor;
  if (!ed) {
    vscode.window.showWarningMessage('CiteTruth: open a .bib file first.');
    return;
  }
  const entries = parseBibtexWithLines(ed.document.getText());
  if (entries.length === 0) {
    vscode.window.showWarningMessage('CiteTruth: no BibTeX @entries found in the active file.');
    return;
  }

  const timeoutMs = Number(vscode.workspace.getConfiguration('citeTruth').get('timeoutMs', 10000));
  const results = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `CiteTruth: Verifying ${entries.length} BibTeX citation(s)...`,
      cancellable: false,
    },
    async (progress) =>
      verifyBatch(entries, {
        timeoutMs,
        onProgress: (done, total) => {
          progress.report({ message: `${done}/${total}`, increment: 100 / total });
        },
      })
  );

  applyDiagnostics(ed.document, results);
  showDashboard(results, `CiteTruth — ${entries.length} BibTeX Entry Check`);
}

async function verifySelection() {
  const ed = vscode.window.activeTextEditor;
  if (!ed) {
    vscode.window.showWarningMessage('CiteTruth: select a citation, DOI, or arXiv ID first.');
    return;
  }
  const selectedText = ed.document.getText(ed.selection).trim();
  if (!selectedText) {
    vscode.window.showWarningMessage('CiteTruth: please highlight a citation, DOI, or arXiv ID first.');
    return;
  }

  const bibEntries = parseBibtexWithLines(selectedText);
  const entries = bibEntries.length > 0 ? bibEntries : [parsePlainTextCitation(selectedText)];
  const timeoutMs = Number(vscode.workspace.getConfiguration('citeTruth').get('timeoutMs', 10000));

  const results = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'CiteTruth: Verifying selection...',
      cancellable: false,
    },
    async () => verifyBatch(entries, { timeoutMs })
  );

  showDashboard(results, 'CiteTruth — Selection Verification');
}

function activate(context) {
  diagnosticCollection = vscode.languages.createDiagnosticCollection('cite-truth');
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99);
  statusBarItem.command = 'citeTruth.verifyActiveBib';

  context.subscriptions.push(
    diagnosticCollection,
    statusBarItem,
    vscode.commands.registerCommand('citeTruth.verifyActiveBib', verifyActiveBib),
    vscode.commands.registerCommand('citeTruth.verifySelection', verifySelection),
    vscode.commands.registerCommand('citeTruth.exportFixedBib', openFixedBibEditor),
    vscode.commands.registerCommand('citeTruth.openWebApp', () => {
      vscode.env.openExternal(vscode.Uri.parse('https://kestreldevtools.site/cite.html'));
    }),
    vscode.window.onDidChangeActiveTextEditor(updateStatusBarVisibility)
  );

  updateStatusBarVisibility();
}

function deactivate() {
  if (diagnosticCollection) diagnosticCollection.dispose();
  if (statusBarItem) statusBarItem.dispose();
}

module.exports = { activate, deactivate };
