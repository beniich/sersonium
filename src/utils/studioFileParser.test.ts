import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  detectStudioFormat,
  extractTextFromDocxBuffer,
  extractTextFromDocxXml,
} from './studioFileParser';
import { buildDefaultArtifactsFromRun } from './documentExport';
import { sanitizeStudioAttachments } from '../../server/orbit/agentRunner';
import type { RunRecord } from '../types/agent';

test('detectStudioFormat recognizes supported formats and rejects unsafe extensions', () => {
  assert.equal(detectStudioFormat('AO_08_2026.pdf'), 'pdf');
  assert.equal(detectStudioFormat('RC_Marche.DOCX'), 'docx');
  assert.equal(detectStudioFormat('notes.txt'), 'txt');
  assert.equal(detectStudioFormat('bpde.csv'), 'csv');
  assert.equal(detectStudioFormat('script.exe'), null);
  assert.equal(detectStudioFormat('payload.html'), null);
});

test('extractTextFromDocxXml decodes paragraphs, tables, and XML entities', () => {
  const sampleXml = `
    <w:document>
      <w:body>
        <w:p><w:r><w:t>RÉSUMÉ DU MARCHÉ &amp; CLAUSES</w:t></w:r></w:p>
        <w:tbl>
          <w:tr>
            <w:tc><w:p><w:r><w:t>Estimation TTC</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>995 622,00 DH</w:t></w:r></w:p></w:tc>
          </w:tr>
        </w:tbl>
      </w:body>
    </w:document>
  `;
  const text = extractTextFromDocxXml(sampleXml);
  assert.ok(text.includes('RÉSUMÉ DU MARCHÉ & CLAUSES'));
  assert.ok(text.includes('Estimation TTC'));
  assert.ok(text.includes('995 622,00 DH'));
});

test('extractTextFromDocxBuffer extracts text from a real zipped DOCX archive', async () => {
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    '<w:document><w:body><w:p><w:r><w:t>Appel d’offres AO 08/2026</w:t></w:r></w:p></w:body></w:document>'
  );
  const buffer = await zip.generateAsync({ type: 'arraybuffer' });
  const extracted = await extractTextFromDocxBuffer(buffer);
  assert.equal(extracted, 'Appel d’offres AO 08/2026');
});

test('sanitizeStudioAttachments filters unsupported files and strips base64 from persisted copies', () => {
  const { attachments, persistedAttachments } = sanitizeStudioAttachments([
    {
      id: 'att-1',
      name: '../../RC<script>.pdf',
      format: 'pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2048,
      base64Data: 'JVBERi0xLjQ=',
    },
    {
      id: 'att-bad',
      name: 'malware.exe',
      format: 'exe',
      sizeBytes: 100,
    },
  ]);

  assert.equal(attachments.length, 1);
  assert.equal(attachments[0].base64Data, 'JVBERi0xLjQ=');
  assert.ok(!attachments[0].name.includes('<'));
  assert.equal(persistedAttachments.length, 1);
  assert.equal(persistedAttachments[0].base64Data, undefined);
});

test('buildDefaultArtifactsFromRun produces structured multi-tab deliverables for legacy runs', () => {
  const legacyRun: RunRecord = {
    id: 'run-legacy-1',
    agentId: 'r1',
    agentName: 'Trend Scout',
    groupId: 'research',
    groupTitle: 'Research',
    status: 'success',
    durationMs: 420,
    timestamp: '2026-12-07T10:00:00.000Z',
    summary: 'Identified 3 high-priority infrastructure trends.',
    logs: [],
    deliverables: ['Trend matrix Q4', 'Signal scorecard'],
    nextActions: ['Share with Content pillar'],
  };

  const tabs = buildDefaultArtifactsFromRun(legacyRun);
  assert.equal(tabs.length, 2);
  assert.equal(tabs[0].sections[0].kind, 'keyValues');
  assert.equal(tabs[1].sections[0].kind, 'bullets');
});
