import { HwpDocument } from '@rhwp/core';
import { MAX_PAGES } from './limits';

export function checkPageCount(count: number): number {
  if (!Number.isInteger(count) || count < 1 || count > MAX_PAGES) {
    throw new Error('문서의 쪽수가 허용 범위를 벗어났습니다.');
  }
  return count;
}

export function openPaginatedDocument(bytes: Uint8Array) {
  // rhwp builds page flow from the source section, paragraph and line metrics.
  // Retain that result for this read-only session, independently of viewport zoom.
  const document = new HwpDocument(bytes);
  try {
    const pageCount = checkPageCount(document.pageCount());
    let closed = false;
    return {
      pageCount,
      renderPage(index: number): string {
        if (closed) throw new Error('문서가 닫혔습니다.');
        if (!Number.isInteger(index) || index < 0 || index >= pageCount) {
          throw new Error('문서에 해당 쪽이 없습니다.');
        }
        return document.renderPageSvg(index);
      },
      close() {
        if (closed) return;
        closed = true;
        document.free();
      },
    };
  } catch (error) {
    document.free();
    throw error;
  }
}
