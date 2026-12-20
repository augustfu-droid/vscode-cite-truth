# CiteTruth — AI BibTeX & DOI Citation Verifier

> **Catch AI-hallucinated citations, fake DOIs, and swapped publication years before you submit.**  
> Zero runtime dependencies · Official Crossref, OpenAlex & arXiv APIs · Inline `.bib` Diagnostics · 1-Click Auto-Fixed BibTeX

LLMs routinely invent plausible-looking DOIs, shift publication years, or mangle author lists when helping draft literature reviews. **CiteTruth** verifies every entry in your `.bib` file right inside **Cursor, Windsurf, Antigravity, VSCodium, or VS Code** and gives a clear traffic-light verdict:

- **`VERIFIED`**: Confirmed via exact DOI / arXiv ID or high-confidence title + author + year match (with real citation count & canonical link).
- **`MISMATCH`**: Real paper found, but year, authors, or DOI differs — highlights exact field diffs inline and generates an auto-corrected BibTeX entry.
- **`SUSPECTED_HALLUCINATION`**: DOI returns `404` and no matching work exists across Crossref, OpenAlex, or arXiv.

## Commands

- **CiteTruth: Verify Active `.bib` File** (also available from the `.bib` editor right-click menu and status bar)
- **CiteTruth: Verify Selected Citation / DOI** (select any reference line, DOI, or arXiv ID in `.tex` / `.md` / `.txt`)
- **CiteTruth: Open Auto-Fixed `.bib` in New Editor**
- **CiteTruth: Open Free Browser Verifier** (`https://kestreldevtools.site/cite.html`)

## Privacy

- **Zero Telemetry**: No analytics, no accounts, no intermediary servers storing your manuscript. Lookups go directly from your editor to official public Crossref, OpenAlex, and arXiv endpoints only when you run a verification command.

## Companion Tools by Kestrel DevTools

- **Free Zero-Install Browser App**: [kestreldevtools.site/cite.html](https://kestreldevtools.site/cite.html)
- **CLI & Stdio MCP Server**: `npx cite-truth` ([GitHub](https://github.com/augustfu-droid/cite-truth) · [npm](https://www.npmjs.com/package/cite-truth))
- **Agent Usage Radar (Official MCP Registry)**: Audit local token spend across 38+ AI tools ([kestreldevtools.site/radar.html](https://kestreldevtools.site/radar.html))
- **RulesLint (Official MCP Registry)**: Audit `CLAUDE.md` / `AGENTS.md` / `.cursorrules` for hidden backdoors ([Open VSX](https://open-vsx.org/extension/kestrel-devtools/rules-lint-vscode) · [kestreldevtools.site/rules.html](https://kestreldevtools.site/rules.html))
- **MCP Bloat Auditor**: [Open VSX](https://open-vsx.org/extension/kestrel-devtools/mcp-bloat-vscode) · **TokenGuard**: [Open VSX](https://open-vsx.org/extension/kestrel-devtools/tokenguard-vscode)
