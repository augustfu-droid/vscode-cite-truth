'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  normalizeDoi,
  normalizeArxivId,
  parseBibtexWithLines,
  parsePlainTextCitation,
  titleSimilarity,
  authorOverlap,
  scoreMatch,
  verifyEntry,
} = require('../src/core/verifier');

test('parseBibtexWithLines extracts nested braces, accents, and accurate 0-based line numbers', () => {
  const bib = [
    '% sample bibliography',
    '@inproceedings{vaswani2017attention,',
    '  title = {{Attention Is All You Need}},',
    '  author = {Vaswani, Ashish and Shazeer, Noam},',
    '  year = {2017},',
    '  eprint = {1706.03762}',
    '}',
    '',
    '@article{fake2026,',
    '  title = {Completely Invented Quantum Paper},',
    '  author = {M{\\\"u}ller, Hans},',
    '  year = {2026},',
    '  doi = {10.9999/fake.doi.123}',
    '}',
  ].join('\n');

  const entries = parseBibtexWithLines(bib);
  assert.equal(entries.length, 2);
  assert.equal(entries[0].key, 'vaswani2017attention');
  assert.equal(entries[0].line, 1);
  assert.equal(entries[0].title, 'Attention Is All You Need');
  assert.equal(entries[0].arxivId, '1706.03762');
  assert.equal(entries[1].key, 'fake2026');
  assert.equal(entries[1].line, 8);
  assert.equal(entries[1].doi, '10.9999/fake.doi.123');
});

test('normalizeDoi and normalizeArxivId handle URLs and prefixes cleanly', () => {
  assert.equal(normalizeDoi('https://doi.org/10.1145/3292500.3330701.'), '10.1145/3292500.3330701');
  assert.equal(normalizeDoi('doi: 10.1038/NATURE14539'), '10.1038/nature14539');
  assert.equal(normalizeArxivId('https://arxiv.org/abs/1706.03762v7'), '1706.03762');
  assert.equal(normalizeArxivId('arXiv:2303.08774'), '2303.08774');
});

test('parsePlainTextCitation extracts title, year, authors, and arXiv ID', () => {
  const parsed = parsePlainTextCitation('Vaswani et al. (2017). Attention Is All You Need. arXiv:1706.03762');
  assert.equal(parsed.year, 2017);
  assert.equal(parsed.arxivId, '1706.03762');
  assert.match(parsed.title, /Attention Is All You Need/i);
  assert.ok(parsed.authors.length >= 1);
});

test('titleSimilarity and authorOverlap score exact vs mismatched citations', () => {
  assert.equal(titleSimilarity('Attention Is All You Need', 'attention is all you need!'), 1);
  assert.ok(titleSimilarity('Attention Is All You Need', 'Deep Residual Learning') < 0.2);
  assert.equal(authorOverlap(['Vaswani, Ashish', 'Shazeer, Noam'], ['Ashish Vaswani', 'Noam Shazeer']), 1);
  assert.equal(authorOverlap(['Vaswani, Ashish'], ['John Smith']), 0);
});

test('canonical citation-count tie-breaker prefers original 2017 paper over low-cited 2025 reprint', () => {
  const cited = { title: 'Attention Is All You Need', authors: ['Vaswani'], year: null, doi: null, arxivId: null };
  const canonical = { title: 'Attention Is All You Need', authors: ['Ashish Vaswani'], year: 2017, citations: 120000 };
  const reprint = { title: 'Attention Is All You Need', authors: ['Ashish Vaswani'], year: 2025, citations: 2 };
  const s1 = scoreMatch(cited, canonical);
  const s2 = scoreMatch(cited, reprint);
  assert.ok(s1.composite > s2.composite);
});

test('verifyEntry returns VERIFIED on matching Crossref DOI response', async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      message: {
        title: ['Deep Residual Learning for Image Recognition'],
        author: [{ given: 'Kaiming', family: 'He' }],
        issued: { 'date-parts': [[2016]] },
        DOI: '10.1109/cvpr.2016.90',
        'container-title': ['CVPR'],
        'is-referenced-by-count': 200000,
      },
    }),
  });
  const res = await verifyEntry(
    {
      type: 'inproceedings',
      key: 'he2016',
      title: 'Deep Residual Learning for Image Recognition',
      authors: ['He, Kaiming'],
      year: 2016,
      doi: '10.1109/cvpr.2016.90',
      rawFields: {},
    },
    { fetchImpl: mockFetch }
  );
  assert.equal(res.verdict, 'VERIFIED');
  assert.equal(res.diffs.length, 0);
  assert.equal(res.match.citations, 200000);
});

test('verifyEntry returns MISMATCH with field diffs and auto-fixed BibTeX on wrong year', async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      message: {
        title: ['Deep Residual Learning for Image Recognition'],
        author: [{ given: 'Kaiming', family: 'He' }],
        issued: { 'date-parts': [[2016]] },
        DOI: '10.1109/cvpr.2016.90',
        'container-title': ['CVPR'],
      },
    }),
  });
  const res = await verifyEntry(
    {
      type: 'inproceedings',
      key: 'he2019wrong',
      title: 'Deep Residual Learning for Image Recognition',
      authors: ['He, Kaiming'],
      year: 2019,
      doi: '10.1109/cvpr.2016.90',
      rawFields: { year: '2019' },
    },
    { fetchImpl: mockFetch }
  );
  assert.equal(res.verdict, 'MISMATCH');
  assert.ok(res.diffs.some((d) => d.includes('2019') && d.includes('2016')));
  assert.match(res.fixedBibtex, /year = \{2016\}/);
});

test('verifyEntry returns SUSPECTED_HALLUCINATION when DOI 404s and searches return empty', async () => {
  const mockFetch = async () => ({
    ok: false,
    status: 404,
    json: async () => ({}),
    text: async () => '',
  });
  const res = await verifyEntry(
    {
      type: 'article',
      key: 'ghost2026',
      title: 'Hallucinated Quantum Blockchain Transformers',
      authors: ['Nobody, Alice'],
      year: 2026,
      doi: '10.9999/nonexistent.2026',
      rawFields: {},
    },
    { fetchImpl: mockFetch }
  );
  assert.equal(res.verdict, 'SUSPECTED_HALLUCINATION');
  assert.equal(res.fixedBibtex, null);
});
