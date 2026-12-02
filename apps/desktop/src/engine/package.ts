import { Inflate } from 'fflate';
import { SaxesParser } from 'saxes';
import { checkFileSize, MAX_FILE_BYTES, type Format } from './limits';

const MAX_ENTRIES = 4096;
const MAX_EXPANDED = 256 * 1024 * 1024;
const MAX_DEPTH = 128;
const EXPECTED_MIME = 'application/hwp+zip';
const localSignature = 0x04034b50;
const centralSignature = 0x02014b50;
const endSignature = 0x06054b50;
const invalidArchive = () => new Error('HWPX ZIP 디렉터리 또는 항목 헤더가 손상되었습니다.');

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let n = 0; n < 8; n++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  return crc >>> 0;
});

interface Entry {
  name: string;
  data: Uint8Array;
  method: number;
  size: number;
  checksum: number;
}

interface PackageReferences {
  items: Map<string, { href: string; embedded: boolean }>;
  spine: string[];
}

function inspectEntry({ name, data, method, size, checksum }: Entry, refs: PackageReferences) {
  const isXml = /\.(?:xml|hpf|rdf)$/i.test(name);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const xml = isXml ? new SaxesParser() : null;
  const tags: string[] = [];
  let actual = 0, crc = 0xffffffff, mime = '';
  xml?.on('opentag', tag => {
    const local = tag.name.split(':').pop()!;
    const parent = tags.at(-1);
    tags.push(local);
    if (tags.length > MAX_DEPTH) throw new Error(`${name}: XML 깊이 제한(128)을 초과했습니다.`);
    if (name === 'META-INF/manifest.xml' && local === 'encryption-data') {
      throw new Error('암호화된 HWPX 문서는 현재 열 수 없습니다.');
    }
    if (name !== 'Contents/content.hpf') return;
    if (!parent && local !== 'package') throw new Error('Contents/content.hpf: 패키지 루트가 잘못되었습니다.');
    if (local === 'item' && parent === 'manifest') {
      const { id, href, isEmbeded } = tag.attributes;
      if (!id || !href || refs.items.has(id) || refs.items.size >= MAX_ENTRIES) {
        throw new Error('Contents/content.hpf: 잘못된 manifest 항목입니다.');
      }
      refs.items.set(id, { href, embedded: isEmbeded !== '0' });
    }
    if (local === 'itemref' && parent === 'spine') {
      if (refs.spine.length >= MAX_ENTRIES) throw new Error('Contents/content.hpf: spine 항목 수를 초과했습니다.');
      refs.spine.push(tag.attributes.idref);
    }
  });
  xml?.on('closetag', () => { tags.pop(); });
  xml?.on('doctype', () => { throw new Error(`${name}: XML DTD를 허용하지 않습니다.`); });
  xml?.on('error', (error) => { throw new Error(`${name}: ${error.message}`); });

  function consume(bytes: Uint8Array) {
    actual += bytes.length;
    if (actual > size) throw new Error(`${name}: 압축 해제 결과가 선언된 크기를 초과했습니다.`);
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    if (xml) xml.write(decoder.decode(bytes, { stream: true }));
    if (name === 'mimetype') mime += decoder.decode(bytes, { stream: true });
  }

  // Small deflate input chunks bound transient output even when ZIP metadata lies.
  const inflate = method === 8 ? new Inflate(consume) : null;
  const chunkSize = 8192;
  if (inflate && !data.length) throw invalidArchive();
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    const chunk = data.subarray(offset, offset + chunkSize);
    if (inflate) inflate.push(chunk, offset + chunk.length === data.length);
    else consume(chunk);
  }
  if (actual !== size || ((crc ^ 0xffffffff) >>> 0) !== checksum) {
    throw new Error(`${name}: ZIP 항목의 크기 또는 CRC가 일치하지 않습니다.`);
  }
  if (xml) xml.write(decoder.decode()).close();
  if (name === 'mimetype' && mime + decoder.decode() !== EXPECTED_MIME) {
    throw new Error('HWPX 문서의 MIME 형식이 아닙니다.');
  }
}

function inspectPackage(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => v.getUint16(at, true);
  const u32 = (at: number) => v.getUint32(at, true);
  // EOCD includes a variable-length comment. Agree on a single disk and one index.
  let end = bytes.length - 22;
  const earliest = Math.max(0, end - 65535);
  while (end >= earliest && (u32(end) !== endSignature || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < earliest || u32(end + 4) !== 0 || u16(end + 8) !== u16(end + 10)) throw invalidArchive();
  const count = u16(end + 10);
  if (!count || count > MAX_ENTRIES) throw new Error('HWPX 항목 수가 허용 범위(1–4096)를 벗어났습니다.');
  const central = u32(end + 16);
  if (central + u32(end + 12) !== end) throw invalidArchive();
  const entries = new Map<string, Entry>();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let at = central, total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || u32(at) !== centralSignature || u16(at + 34) !== 0) throw invalidArchive();
    const nameLength = u16(at + 28), nameStart = at + 46;
    const next = nameStart + nameLength + u16(at + 30) + u16(at + 32);
    if (next > end) throw invalidArchive();
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    const parts = name.replace(/\/$/, '').split('/');
    if (!name || /[\\:\x00-\x1f]/.test(name) || parts.some(p => !p || p === '.' || p === '..') || entries.has(name)) {
      throw new Error('HWPX에 잘못된 경로 또는 중복된 파일 이름이 있습니다.');
    }
    const flags = u16(at + 8), method = u16(at + 10), size = u32(at + 24), packed = u32(at + 20);
    if (flags & 1) throw new Error('암호화된 ZIP 항목은 열 수 없습니다.');
    if (method !== 0 && method !== 8) throw new Error(`${name}: 지원하지 않는 압축 방식입니다.`);
    total += size;
    if (size > MAX_FILE_BYTES || total > MAX_EXPANDED || (name === 'mimetype' && size > 128)) {
      throw new Error(`${name}: HWPX 압축 해제 크기 제한을 초과했습니다.`);
    }
    const local = u32(at + 42);
    if (local + 30 > central || u32(local) !== localSignature || u16(local + 8) !== method ||
        u16(local + 6) !== flags || u16(local + 26) !== nameLength) throw invalidArchive();
    const localName = bytes.subarray(local + 30, local + 30 + nameLength);
    const start = local + 30 + nameLength + u16(local + 28);
    if (start + packed > central || decoder.decode(localName) !== name || (method === 0 && size !== packed)) {
      throw invalidArchive();
    }
    entries.set(name, { name, data: bytes.subarray(start, start + packed), method, size, checksum: u32(at + 16) });
    at = next;
  }
  if (at !== end) throw invalidArchive();
  for (const required of ['mimetype', 'Contents/content.hpf', 'Contents/header.xml']) {
    if (!entries.has(required)) throw new Error(`HWPX 필수 항목이 없습니다 (${required}).`);
  }

  // Check encryption metadata before parsing the (possibly encrypted) body XML.
  const refs: PackageReferences = { items: new Map(), spine: [] };
  const protection = entries.get('META-INF/manifest.xml');
  if (protection) inspectEntry(protection, refs);
  for (const entry of entries.values()) {
    if (entry !== protection) inspectEntry(entry, refs);
  }
  for (const item of refs.items.values()) {
    if (item.embedded && !entries.has(item.href)) {
      throw new Error(`Contents/content.hpf: 참조하는 패키지 항목이 없습니다 (${item.href}).`);
    }
  }
  let sections = 0;
  for (const id of refs.spine) {
    const item = refs.items.get(id);
    if (!item) throw new Error(`Contents/content.hpf: spine 참조가 잘못되었습니다 (${id}).`);
    if (item.embedded && /(?:^|\/)section[^/]*\.xml$/i.test(item.href)) sections++;
  }
  if (!sections) throw new Error('Contents/content.hpf: spine에 본문 구역이 없습니다.');
}

export function inspectDocument(bytes: Uint8Array): Format {
  checkFileSize(bytes.length);
  if ([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((b, i) => bytes[i] === b)) {
    // The engine will validate the FileHeader stream, version, encryption and records.
    if (bytes.length < 512) throw new Error('HWP 복합 파일 헤더가 잘렸습니다.');
    return 'HWP';
  }
  if (bytes.length >= 4 && new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) === localSignature) {
    inspectPackage(bytes);
    return 'HWPX';
  }
  throw new Error('HWP 5.x 또는 HWPX 파일로 인식할 수 없습니다.');
}
