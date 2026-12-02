// Run from the desktop package after npm ci. Only project test documents are written.
import { readFile, writeFile } from 'node:fs/promises';
import init, { HwpDocument, version } from '@rhwp/core';

const binary = await readFile(new URL(import.meta.resolve('@rhwp/core/rhwp_bg.wasm')));
await init({ module_or_path: binary });
if (version() !== '0.9.1') throw new Error('Review fixture changes before switching engine versions.');
// Fixed test-only widths decouple the generated input from local build-machine fonts.
globalThis.measureTextWidth = (_font, text) => Array.from(text).length * 10;
const doc = HwpDocument.createEmpty();
try {
  doc.createBlankDocument();
  const title = '문서 열람 검증';
  doc.insertText(0, 0, 0, title);
  doc.splitParagraph(0, 0, title.length);
  const { controlIdx } = JSON.parse(doc.createTable(0, 1, 0, 2, 2));
  for (const [cell, value] of ['항목', '결과', '표 내용', '정상'].entries()) {
    doc.insertTextInCell(0, 1, controlIdx, cell, 0, 0, value);
  }
  doc.insertPageBreak(0, 1, 0);
  const paragraph = doc.getParagraphCount(0) - 1;
  const second = '두 번째 쪽';
  doc.insertText(0, paragraph, 0, second);
  doc.splitParagraph(0, paragraph, second.length);
  const redPixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVQI12P4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
  doc.insertPicture(0, paragraph + 1, 0, '[]', redPixel, 3600, 3600, 1, 1, 'png', '붉은 정사각형');
  const root = new URL('../../../tests/fixtures/', import.meta.url);
  await writeFile(new URL('two-pages.hwp', root), doc.exportHwp());
  await writeFile(new URL('two-pages.hwpx', root), doc.exportHwpx());
} finally {
  doc.free();
}
