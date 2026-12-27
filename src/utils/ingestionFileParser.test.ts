import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { NATIVE_TARGET_IDS } from '../data/ingestionSchemas';
import {
  applyColumnMapping,
  detectCsvDelimiter,
  parseCsvMatrix,
  parseJsonImportText,
  parseQrFieldPayload,
  parseXlsxBuffer,
} from './ingestionFileParser';

test('detectCsvDelimiter picks semicolon, comma, or tab correctly', () => {
  assert.equal(detectCsvDelimiter('sku;name;qty\nA;B;1'), ';');
  assert.equal(detectCsvDelimiter('sku,name,qty\nA,B,1'), ',');
  assert.equal(detectCsvDelimiter('sku\tname\tqty\nA\tB\t1'), '\t');
});

test('parseCsvMatrix handles UTF-8 BOM, quoted values, and embedded newlines', () => {
  const csv = '\uFEFFsku;name;note\nFLT-1;"Filtre ""F7""";"Ligne 1\nLigne 2"\nFLT-2;Courroie;OK';
  const parsed = parseCsvMatrix(csv);
  assert.equal(parsed.delimiter, ';');
  assert.deepEqual(parsed.matrix[0], ['sku', 'name', 'note']);
  assert.equal(parsed.matrix.length, 3);
  assert.equal(parsed.matrix[1][1], 'Filtre "F7"');
  assert.equal(parsed.matrix[1][2], 'Ligne 1\nLigne 2');
  assert.equal(parsed.matrix[2][0], 'FLT-2');
});

test('parseXlsxBuffer parses a real minimal XLSX workbook with sharedStrings and numbers', async () => {
  const zip = new JSZip();
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
      <sheets><sheet name="Stock" sheetId="1" r:id="rId1"/></sheets>
    </workbook>`
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8"?>
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
    </Relationships>`
  );
  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="5" uniqueCount="5">
      <si><t>sku</t></si>
      <si><t>name</t></si>
      <si><t>quantity</t></si>
      <si><t>XLS-01</t></si>
      <si><t>Joint torique</t></si>
    </sst>`
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
      <sheetData>
        <row r="1">
          <c r="A1" t="s"><v>0</v></c>
          <c r="B1" t="s"><v>1</v></c>
          <c r="C1" t="s"><v>2</v></c>
        </row>
        <row r="2">
          <c r="A2" t="s"><v>3</v></c>
          <c r="B2" t="s"><v>4</v></c>
          <c r="C2"><v>25</v></c>
        </row>
      </sheetData>
    </worksheet>`
  );

  const arrayBuffer = await zip.generateAsync({ type: 'arraybuffer' });
  const sheets = await parseXlsxBuffer(arrayBuffer);
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].name, 'Stock');
  assert.deepEqual(sheets[0].headers, ['sku', 'name', 'quantity']);
  assert.equal(sheets[0].rows.length, 1);
  assert.equal(sheets[0].rows[0].sku, 'XLS-01');
  assert.equal(sheets[0].rows[0].name, 'Joint torique');
  assert.equal(sheets[0].rows[0].quantity, '25');
});

test('parseJsonImportText supports arrays and wrapped records payloads', () => {
  const direct = parseJsonImportText('[{"sku":"A1","qty":3},{"sku":"A2","qty":7}]');
  assert.equal(direct.rows.length, 2);
  assert.equal(direct.rows[0].sku, 'A1');

  const wrapped = parseJsonImportText('{"records":[{"title":"T1"}]}');
  assert.equal(wrapped.rows.length, 1);
  assert.equal(wrapped.rows[0].title, 'T1');
});

test('applyColumnMapping maps columns and optionally preserves unmapped values', () => {
  const rows = [{ Code: 'S1', Nom: 'Vis', Extra: 'Boite rouge' }];
  const mappedOnly = applyColumnMapping(rows, { sku: 'Code', name: 'Nom' }, false);
  assert.deepEqual(mappedOnly, [{ sku: 'S1', name: 'Vis' }]);

  const withExtra = applyColumnMapping(rows, { sku: 'Code', name: 'Nom' }, true);
  assert.deepEqual(withExtra, [{ sku: 'S1', name: 'Vis', Extra: 'Boite rouge' }]);
});

test('parseQrFieldPayload resolves SKU, URL params, asset tag, and service target', () => {
  const skuIntent = parseQrFieldPayload('SKU:hvac-01');
  assert.equal(skuIntent.kind, 'inventory');
  assert.equal(skuIntent.suggestedTargetId, NATIVE_TARGET_IDS.INVENTORY_MOVEMENTS);
  assert.equal(skuIntent.prefill.sku, 'HVAC-01');

  const urlIntent = parseQrFieldPayload('https://sensorium.local/app?service=supervision-iot-gtb-svc-1');
  assert.equal(urlIntent.kind, 'service');
  assert.equal(urlIntent.suggestedTargetId, 'service:supervision-iot-gtb-svc-1');

  const knownIntent = parseQrFieldPayload('abc-999', ['ABC-999']);
  assert.equal(knownIntent.kind, 'inventory');
  assert.equal(knownIntent.prefill.sku, 'ABC-999');

  const assetUrl = parseQrFieldPayload('https://sensorium.local/?asset=cta-04');
  assert.equal(assetUrl.kind, 'asset');
  assert.equal(assetUrl.prefill.assetTag, 'CTA-04');
});
