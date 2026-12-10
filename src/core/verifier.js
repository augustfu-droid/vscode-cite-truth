'use strict';

const DOI_RE = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/;
const ARXIV_RE = /(?:arXiv:\s*|arxiv\.org\/(?:abs|pdf)\/)(\d{4}\.\d{4,5}(?:v\d+)?)/i;
const YEAR_RE = /\b(19\d{2}|20\d{2})\b/;
const USER_AGENT = 'CiteTruth-VSCode/1.0.0 (https://kestreldevtools.site/cite.html)';

function cleanLatex(str) {
  if (!str) return '';
  return String(str)
    .replace(/\\["'`^~=.uvHcdbtr]\{?([A-Za-z])\}?/g, '$1')
    .replace(/\\&/g, '&')
    .replace(/---/g, '—')
    .replace(/--/g, '–')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDoi(raw) {
  if (!raw) return null;
  const cleaned = String(raw)
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .replace(/[.,;)\]]+$/, '');
  const m = cleaned.match(DOI_RE);
  return m ? m[1].toLowerCase() : null;
}

function normalizeArxivId(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  const m = s.match(ARXIV_RE) || s.match(/^(\d{4}\.\d{4,5}(?:v\d+)?)$/);
  return m ? m[1].replace(/v\d+$/i, '') : null;
}

function parseBibFields(body) {
  const fields = {};
  let i = 0;
  const n = body.length;
  while (i < n) {
    while (i < n && /[\s,]/.test(body[i])) i++;
    if (i >= n) break;
    const keyStart = i;
    while (i < n && /[A-Za-z0-9_-]/.test(body[i])) i++;
    const key = body.slice(keyStart, i).toLowerCase();
    while (i < n && /\s/.test(body[i])) i++;
    if (body[i] !== '=') {
      while (i < n && body[i] !== ',') i++;
      continue;
    }
    i++;
    while (i < n && /\s/.test(body[i])) i++;
    let val = '';
    if (body[i] === '{') {
      let depth = 0;
      const start = i + 1;
      while (i < n) {
        if (body[i] === '{') depth++;
        else if (body[i] === '}') {
          depth--;
          if (depth === 0) {
            val = body.slice(start, i);
            i++;
            break;
          }
        }
        i++;
      }
    } else if (body[i] === '"') {
      i++;
      const start = i;
      while (i < n && !(body[i] === '"' && body[i - 1] !== '\\')) i++;
      val = body.slice(start, i);
      if (body[i] === '"') i++;
    } else {
      const start = i;
      while (i < n && body[i] !== ',' && body[i] !== '\n') i++;
      val = body.slice(start, i).trim();
    }
    if (key) fields[key] = cleanLatex(val);
  }
  return fields;
}

function offsetToLine(text, offset) {
  let line = 0;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

function parseBibtexWithLines(text) {
  const entries = [];
  if (typeof text !== 'string') return entries;
  const headerRe = /@([A-Za-z]+)\s*\{\s*([^,\s]+)\s*,/g;
  let match;
  while ((match = headerRe.exec(text)) !== null) {
    const type = match[1].toLowerCase();
    if (type === 'comment' || type === 'preamble' || type === 'string') continue;
    const key = match[2].trim();
    const startIdx = match.index + match[0].length;
    let depth = 1;
    let i = startIdx;
    while (i < text.length && depth > 0) {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') depth--;
      i++;
    }
    const body = text.slice(startIdx, Math.max(startIdx, i - 1));
    const fields = parseBibFields(body);
    const authors = fields.author
      ? fields.author.split(/\s+and\s+/i).map((a) => a.trim()).filter(Boolean)
      : [];
    const yearMatch = fields.year ? fields.year.match(YEAR_RE) : null;
    const doi = normalizeDoi(fields.doi || fields.url || '');
    const arxivId = normalizeArxivId(fields.eprint || fields.arxiv || fields.url || fields.journal || '');

    entries.push({
      type,
      key,
      line: offsetToLine(text, match.index),
      title: fields.title || '',
      authors,
      year: yearMatch ? Number(yearMatch[1]) : null,
      doi,
      arxivId,
      venue: fields.journal || fields.booktitle || fields.publisher || '',
      rawFields: fields,
    });
    headerRe.lastIndex = i;
  }
  return entries;
}

function parsePlainTextCitation(rawText) {
  const cleaned = String(rawText || '').trim();
  const doi = normalizeDoi(cleaned);
  const arxivId = normalizeArxivId(cleaned);
  const yearMatch = cleaned.match(YEAR_RE);
  const year = yearMatch ? Number(yearMatch[1]) : null;

  let title = cleaned
    .replace(DOI_RE, '')
    .replace(ARXIV_RE, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^\[\d+\]\s*/, '')
    .trim();

  let authors = [];
  const parenSplit = title.split(/\(\s*(?:19|20)\d{2}\s*\)\.?/);
  if (parenSplit.length >= 2) {
    const rawAuth = parenSplit[0].replace(/et\s+al\.?/i, '').trim();
    authors = rawAuth.split(/,|&|\band\b/i).map((a) => a.trim()).filter((a) => a.length >= 2);
    title = parenSplit.slice(1).join(' ').trim();
  }
  title = title.replace(/^["'“”]+|["'“”.,;\s]+$/g, '').split(/\.\s+/)[0] || title;

  return {
    type: 'misc',
    key: 'selection',
    line: 0,
    title: title.trim(),
    authors,
    year,
    doi,
    arxivId,
    venue: '',
    rawFields: {},
  };
}

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSet(str) {
  return new Set(normalizeText(str).split(' ').filter((w) => w.length >= 2));
}

function bigrams(str) {
  const s = normalizeText(str).replace(/\s+/g, ' ');
  const out = new Set();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
}

function titleSimilarity(a, b) {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const ta = tokenSet(na);
  const tb = tokenSet(nb);
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  const union = ta.size + tb.size - inter;
  const jaccard = union > 0 ? inter / union : 0;

  const ba = bigrams(na);
  const bb = bigrams(nb);
  let bInter = 0;
  for (const g of ba) if (bb.has(g)) bInter++;
  const dice = ba.size + bb.size > 0 ? (2 * bInter) / (ba.size + bb.size) : 0;

  return Number((0.6 * jaccard + 0.4 * dice).toFixed(4));
}

function extractSurnames(authors) {
  const list = Array.isArray(authors) ? authors : [];
  const surnames = new Set();
  for (const raw of list) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    let last = '';
    if (clean.includes(',')) {
      last = clean.split(',')[0].trim();
    } else {
      const parts = clean.split(/\s+/).filter(Boolean);
      last = parts[parts.length - 1] || '';
    }
    const norm = last.toLowerCase().replace(/[^a-z]/g, '');
    if (norm.length >= 2) surnames.add(norm);
  }
  return surnames;
}

function authorOverlap(citedAuthors, candAuthors) {
  const a = extractSurnames(citedAuthors);
  const b = extractSurnames(candAuthors);
  if (a.size === 0) return null;
  if (b.size === 0) return 0;
  let hits = 0;
  for (const s of a) if (b.has(s)) hits++;
  return Number((hits / a.size).toFixed(4));
}

function scoreMatch(cited, candidate) {
  const sim = titleSimilarity(cited.title, candidate.title);
  const auth = authorOverlap(cited.authors, candidate.authors);
  const yearDiff = cited.year && candidate.year ? Math.abs(cited.year - candidate.year) : null;
  const doiExact = Boolean(cited.doi && candidate.doi && cited.doi.toLowerCase() === candidate.doi.toLowerCase());
  const arxivExact = Boolean(cited.arxivId && candidate.arxivId && cited.arxivId === candidate.arxivId);

  let composite = sim;
  if (doiExact || arxivExact) composite = Math.max(composite, 0.95);
  if (auth !== null) composite = composite * 0.8 + auth * 0.2;
  if (yearDiff === 0) composite = Math.min(1, composite + 0.05);
  if (sim >= 0.85 && typeof candidate.citations === 'number' && candidate.citations > 0) {
    composite += Math.min(0.03, Math.log10(candidate.citations + 1) * 0.005);
  }

  return {
    titleSim: sim,
    authorOverlap: auth,
    yearDiff,
    doiExact,
    arxivExact,
    composite: Number(composite.toFixed(4)),
  };
}

function formatBibtexEntry(entry, match) {
  const type = entry.type || 'article';
  const key = entry.key || 'ref';
  const fields = { ...(entry.rawFields || {}) };
  if (match) {
    if (match.title) fields.title = match.title;
    if (Array.isArray(match.authors) && match.authors.length) {
      fields.author = match.authors.join(' and ');
    }
    if (match.year) fields.year = String(match.year);
    if (match.doi) fields.doi = match.doi;
    if (match.venue) {
      if (type === 'inproceedings') fields.booktitle = match.venue;
      else fields.journal = match.venue;
    }
    if (match.arxivId && !fields.eprint) {
      fields.eprint = match.arxivId;
    }
  }
  const lines = Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
    .map(([k, v]) => `  ${k} = {${v}}`);
  return `@${type}{${key},\n${lines.join(',\n')}\n}`;
}

function classifyMatch(cited, bestCandidate, bestScore) {
  if (!bestCandidate || !bestScore || (bestScore.titleSim < 0.55 && !bestScore.doiExact && !bestScore.arxivExact)) {
    return {
      verdict: 'SUSPECTED_HALLUCINATION',
      diffs: ['No matching work found across Crossref, OpenAlex, or arXiv.'],
      fixedBibtex: null,
    };
  }

  const diffs = [];
  if (cited.year && bestCandidate.year && Math.abs(cited.year - bestCandidate.year) >= 1) {
    diffs.push(`Year mismatch: cited ${cited.year} vs canonical ${bestCandidate.year}`);
  }
  if (cited.doi && bestCandidate.doi && cited.doi.toLowerCase() !== bestCandidate.doi.toLowerCase()) {
    diffs.push(`DOI mismatch: cited ${cited.doi} vs canonical ${bestCandidate.doi}`);
  }
  if (bestScore.authorOverlap !== null && bestScore.authorOverlap < 0.5) {
    diffs.push(`Author mismatch: low surname overlap (${Math.round(bestScore.authorOverlap * 100)}%)`);
  }
  if (cited.title && bestScore.titleSim < 0.82 && (bestScore.doiExact || bestScore.arxivExact)) {
    diffs.push(`Title differs from DOI/arXiv record ("${bestCandidate.title}")`);
  }

  if (diffs.length > 0) {
    return {
      verdict: 'MISMATCH',
      diffs,
      fixedBibtex: formatBibtexEntry(cited, bestCandidate),
    };
  }

  return {
    verdict: 'VERIFIED',
    diffs: [],
    fixedBibtex: formatBibtexEntry(cited, bestCandidate),
  };
}

async function fetchJsonSafe(url, fetchImpl, timeoutMs) {
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchTextSafe(url, fetchImpl, timeoutMs) {
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function mapCrossrefWork(w) {
  if (!w) return null;
  const title = Array.isArray(w.title) ? w.title[0] : (w.title || '');
  const authors = Array.isArray(w.author)
    ? w.author.map((a) => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean)
    : [];
  const year =
    w.issued?.['date-parts']?.[0]?.[0] ||
    w.published?.['date-parts']?.[0]?.[0] ||
    w.created?.['date-parts']?.[0]?.[0] ||
    null;
  const doi = normalizeDoi(w.DOI);
  const venue = Array.isArray(w['container-title']) ? w['container-title'][0] : '';
  return {
    source: 'Crossref',
    title: cleanLatex(title),
    authors,
    year: year ? Number(year) : null,
    doi,
    arxivId: null,
    venue: venue || '',
    citations: typeof w['is-referenced-by-count'] === 'number' ? w['is-referenced-by-count'] : null,
    url: doi ? `https://doi.org/${doi}` : (w.URL || ''),
  };
}

function mapOpenAlexWork(w) {
  if (!w) return null;
  const doi = normalizeDoi(w.doi);
  const authors = Array.isArray(w.authorships)
    ? w.authorships.map((a) => a.author?.display_name).filter(Boolean)
    : [];
  return {
    source: 'OpenAlex',
    title: cleanLatex(w.display_name || w.title || ''),
    authors,
    year: w.publication_year ? Number(w.publication_year) : null,
    doi,
    arxivId: null,
    venue: w.primary_location?.source?.display_name || '',
    citations: typeof w.cited_by_count === 'number' ? w.cited_by_count : null,
    url: doi ? `https://doi.org/${doi}` : (w.id || ''),
  };
}

function parseArxivAtom(xml) {
  if (!xml || typeof xml !== 'string') return [];
  const entries = [];
  const entryRe = /<entry>([\s\S]*?)<\/entry>/g;
  let m;
  while ((m = entryRe.exec(xml)) !== null) {
    const block = m[1];
    const idM = block.match(/<id>([^<]+)<\/id>/);
    const titleM = block.match(/<title>([\s\S]*?)<\/title>/);
    const pubM = block.match(/<published>(\d{4})-/);
    const authors = [...block.matchAll(/<name>([^<]+)<\/name>/g)].map((x) => x[1].trim());
    const arxivId = normalizeArxivId(idM ? idM[1] : '');
    if (!titleM) continue;
    entries.push({
      source: 'arXiv',
      title: cleanLatex(titleM[1]),
      authors,
      year: pubM ? Number(pubM[1]) : null,
      doi: null,
      arxivId,
      venue: 'arXiv',
      citations: null,
      url: arxivId ? `https://arxiv.org/abs/${arxivId}` : '',
    });
  }
  return entries;
}

async function verifyEntry(entry, { fetchImpl = globalThis.fetch, timeoutMs = 10000 } = {}) {
  const candidates = [];

  if (entry.doi) {
    const cr = await fetchJsonSafe(`https://api.crossref.org/works/${encodeURIComponent(entry.doi)}`, fetchImpl, timeoutMs);
    if (cr?.message) {
      const mapped = mapCrossrefWork(cr.message);
      if (mapped) candidates.push(mapped);
    }
  }

  if (entry.arxivId) {
    const xml = await fetchTextSafe(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(entry.arxivId)}`, fetchImpl, timeoutMs);
    candidates.push(...parseArxivAtom(xml));
  }

  if (entry.title && candidates.length === 0) {
    const q = encodeURIComponent(entry.title);
    const [oa, crSearch] = await Promise.all([
      fetchJsonSafe(`https://api.openalex.org/works?search=${q}&per-page=5`, fetchImpl, timeoutMs),
      fetchJsonSafe(`https://api.crossref.org/works?query.bibliographic=${q}&rows=5`, fetchImpl, timeoutMs),
    ]);
    if (Array.isArray(oa?.results)) {
      for (const w of oa.results) {
        const mapped = mapOpenAlexWork(w);
        if (mapped) candidates.push(mapped);
      }
    }
    if (Array.isArray(crSearch?.message?.items)) {
      for (const w of crSearch.message.items) {
        const mapped = mapCrossrefWork(w);
        if (mapped) candidates.push(mapped);
      }
    }
  }

  let bestCandidate = null;
  let bestScore = null;
  for (const cand of candidates) {
    const sc = scoreMatch(entry, cand);
    if (!bestScore || sc.composite > bestScore.composite) {
      bestScore = sc;
      bestCandidate = cand;
    }
  }

  const classification = classifyMatch(entry, bestCandidate, bestScore);
  return {
    entry,
    match: bestCandidate,
    score: bestScore,
    ...classification,
  };
}

async function verifyBatch(entries, opts = {}) {
  const concurrency = opts.concurrency || 3;
  const results = new Array(entries.length);
  let cursor = 0;

  async function worker() {
    while (cursor < entries.length) {
      const idx = cursor++;
      results[idx] = await verifyEntry(entries[idx], opts);
      if (typeof opts.onProgress === 'function') {
        opts.onProgress(idx + 1, entries.length, results[idx]);
      }
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, entries.length)) }, () => worker());
  await Promise.all(workers);
  return results;
}

module.exports = {
  cleanLatex,
  normalizeDoi,
  normalizeArxivId,
  parseBibtexWithLines,
  parsePlainTextCitation,
  titleSimilarity,
  extractSurnames,
  authorOverlap,
  scoreMatch,
  formatBibtexEntry,
  classifyMatch,
  verifyEntry,
  verifyBatch,
};
