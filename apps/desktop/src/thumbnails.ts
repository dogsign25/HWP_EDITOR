import { createPageImageUrl } from './pageImage';

export const thumbnailRowHeight = 158;

export function visibleThumbnailPages(pageCount: number, scrollTop: number, height: number): number[] {
  if (height <= 0) return [];
  const first = Math.max(0, Math.floor(scrollTop / thumbnailRowHeight) - 1);
  const end = Math.min(pageCount, Math.ceil((scrollTop + height) / thumbnailRowHeight) + 1);
  return Array.from({ length: Math.max(0, end - first) }, (_, index) => first + index);
}

export function scrollTopForThumbnail(page: number, scrollTop: number, height: number): number {
  const top = page * thumbnailRowHeight;
  if (top < scrollTop || height < thumbnailRowHeight) return top;
  return Math.max(scrollTop, top + thumbnailRowHeight - height);
}

// A null URL means rendering failed. Keep the page selectable until it leaves the cache.
export type ThumbnailImages = ReadonlyMap<number, string | null>;

export function createThumbnailQueue(
  renderPage: (page: number) => Promise<string>,
  publish: (images: ThumbnailImages) => void,
) {
  const images = new Map<number, string | null>();
  let wanted: readonly number[] = [];
  let paused = true;
  let running = false;
  let disposed = false;

  async function renderNext() {
    if (disposed || paused || running) return;
    const page = wanted.find(index => !images.has(index));
    if (page === undefined) return;

    running = true;
    let svg: string | null;
    try {
      svg = await renderPage(page);
    } catch {
      svg = null;
    }
    running = false;
    if (disposed) return;
    if (wanted.includes(page)) {
      const url = svg === null ? null : createPageImageUrl(svg);
      images.set(page, url);
      publish(new Map(images));
    }
    void renderNext();
  }

  return {
    update(pages: readonly number[], canRender: boolean) {
      wanted = pages;
      paused = !canRender;
      let changed = false;
      for (const [page, url] of images) {
        if (wanted.includes(page)) continue;
        if (url) URL.revokeObjectURL(url);
        images.delete(page);
        changed = true;
      }
      if (changed) publish(new Map(images));
      void renderNext();
    },
    dispose() {
      disposed = true;
      for (const url of images.values()) {
        if (url) URL.revokeObjectURL(url);
      }
      images.clear();
    },
  };
}
