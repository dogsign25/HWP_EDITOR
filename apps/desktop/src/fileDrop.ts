export function getDroppedDocument({ types, files, items }: Pick<DataTransfer, 'types' | 'files' | 'items'>): File | null {
  if (!types.includes('Files')) return null;

  if (files.length > 1) throw new Error('문서 파일을 한 번에 하나만 놓아 주세요.');
  if (Array.from(items).some(item => item.kind === 'file' && item.webkitGetAsEntry?.()?.isDirectory)) {
    throw new Error('폴더 안에서 열 문서 파일을 골라 놓아 주세요.');
  }
  if (!files.length) throw new Error('놓은 항목에서 로컬 파일을 읽을 수 없습니다.');
  return files[0];
}

export type NativeDropEvent =
  | { kind: 'enter' | 'leave' }
  | { kind: 'error'; message: string }
  | { kind: 'drop'; id: number; name: string };

declare global {
  interface Window {
    __TAURI__?: {
      core: { invoke<T>(command: string, args: Record<string, unknown>): Promise<T> };
    };
  }
}

export async function readNativeDrop(id: number, name: string): Promise<File> {
  const bytes = await window.__TAURI__!.core.invoke<ArrayBuffer | number[]>('read_dropped_document', { id });
  return new File([bytes instanceof ArrayBuffer ? bytes : Uint8Array.from(bytes)], name);
}
