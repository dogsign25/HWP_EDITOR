export const MAX_FILE_BYTES = 64 * 1024 * 1024;
export const MAX_PAGES = 10_000;
export const MAX_SVG_LENGTH = 16 * 1024 * 1024;
export const REQUEST_TIMEOUT_MS = 30_000;

export function checkFileSize(bytes: number) {
  if (!bytes) throw new Error('빈 파일입니다.');
  if (bytes > MAX_FILE_BYTES) throw new Error('64 MiB를 넘는 파일은 현재 열 수 없습니다.');
}

export type Format = 'HWP' | 'HWPX';
export type Request = { kind: 'open'; file: File } | { kind: 'render'; index: number };
export type Result = { format: Format; pageCount: number } | string;
export type Reply = { id: number; result: Result } | { id: number; error: string };
