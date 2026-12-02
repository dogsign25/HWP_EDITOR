import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { checkFileSize, MAX_FILE_BYTES } from '../src/engine/limits';
import { inspectDocument } from '../src/engine/package';

const fixture = (ext: string) => new Uint8Array(readFileSync(new URL(`../../../tests/fixtures/two-pages.${ext}`, import.meta.url)));
const packageFiles = () => unzipSync(fixture('hwpx'));

test('서명으로 HWP와 HWPX를 분류하고 필수 엔트리를 검사한다', () => {
  expect(inspectDocument(fixture('hwp'))).toBe('HWP');
  expect(inspectDocument(fixture('hwpx'))).toBe('HWPX');
  const files = packageFiles();
  delete files['Contents/content.hpf'];
  expect(() => inspectDocument(zipSync(files))).toThrow('Contents/content.hpf');
});

test('빈 파일, 초과 크기, 잘린 헤더를 거부한다', () => {
  expect(() => checkFileSize(0)).toThrow('빈 파일');
  expect(() => checkFileSize(MAX_FILE_BYTES)).not.toThrow();
  expect(() => checkFileSize(MAX_FILE_BYTES + 1)).toThrow('64 MiB');
  expect(() => inspectDocument(fixture('hwp').subarray(0, 10))).toThrow('헤더');
  expect(() => inspectDocument(fixture('hwpx').subarray(0, 10))).toThrow('ZIP');
});

test('패키지 항목의 CRC 및 상대 경로를 검증한다', () => {
  const files = packageFiles();
  const stored = zipSync(files, { level: 0 });
  const marker = Buffer.from(stored).indexOf('application/hwp+zip');
  expect(marker).toBeGreaterThan(0);
  stored[marker]++;
  expect(() => inspectDocument(stored)).toThrow('CRC');
  files['../note.txt'] = strToU8('note');
  expect(() => inspectDocument(zipSync(files))).toThrow('경로');
});

test('XML 문법, DTD와 깊이를 검사하고 항목명을 보고한다', () => {
  const files = packageFiles();
  files['test.xml'] = strToU8('<root>');
  expect(() => inspectDocument(zipSync(files))).toThrow('test.xml');
  files['test.xml'] = strToU8('<!DOCTYPE root><root/>');
  expect(() => inspectDocument(zipSync(files))).toThrow('DTD');
  files['test.xml'] = strToU8('<a>'.repeat(129) + '</a>'.repeat(129));
  expect(() => inspectDocument(zipSync(files))).toThrow('128');
});

test('없는 본문 참조와 암호화 패키지를 명시적으로 거부한다', () => {
  const files = packageFiles();
  delete files['Contents/section0.xml'];
  expect(() => inspectDocument(zipSync(files))).toThrow('section0.xml');
  files['META-INF/manifest.xml'] = strToU8('<manifest><encryption-data/></manifest>');
  expect(() => inspectDocument(zipSync(files))).toThrow('암호화');
});

test('암호로 보호한 두 형식을 비밀번호 없는 읽기 경로에서 거부한다', async () => {
  const { default: init, HwpDocument } = await import('@rhwp/core');
  await init({ module_or_path: readFileSync(new URL('../node_modules/@rhwp/core/rhwp_bg.wasm', import.meta.url)) });
  const source = new HwpDocument(fixture('hwp'));
  try {
    const binary = source.exportHwpWithPassword('viewer-regression');
    expect(inspectDocument(binary)).toBe('HWP');
    expect(() => new HwpDocument(binary)).toThrow();
    const xml = source.exportHwpxWithPassword('viewer-regression');
    expect(() => inspectDocument(xml)).toThrow('암호화');
  } finally {
    source.free();
  }
});
