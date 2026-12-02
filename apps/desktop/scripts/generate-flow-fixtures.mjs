// Project-authored automatic-flow input. No manual page or section breaks.
import { readFile, writeFile } from 'node:fs/promises';
import init, { HwpDocument, version } from '@rhwp/core';

await init({ module_or_path: await readFile(new URL(import.meta.resolve('@rhwp/core/rhwp_bg.wasm'))) });
if (version() !== '0.9.1') throw new Error('Review the engine version before regenerating fixtures.');
globalThis.measureTextWidth = (_font, text) => Array.from(text).length * 10;
const document = HwpDocument.createEmpty();
try {
  document.createBlankDocument();
  document.beginBatch();
  for (let index = 0; index < 120; index++) {
    const text = '자동 페이지 검증 ' + String(index).padStart(3, '0');
    document.insertText(0, index, 0, text);
    if (index < 119) document.splitParagraph(0, index, text.length);
  }
  document.endBatch();
  const root = new URL('../../../tests/fixtures/', import.meta.url);
  await writeFile(new URL('automatic-flow.hwp', root), document.exportHwp());
  await writeFile(new URL('automatic-flow.hwpx', root), document.exportHwpx());
} finally {
  document.free();
}
