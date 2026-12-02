const MAX_CACHED_PAGES = 8;
const MAX_CACHED_BYTES = 32 * 1024 * 1024;

// SVG strings are retained as UTF-16 code units. Keep a per-document LRU budget.
export function createPageCache() {
  const pages = new Map<number, string>();
  let bytes = 0;
  return {
    get(index: number): string | undefined {
      const svg = pages.get(index);
      if (svg !== undefined) {
        pages.delete(index);
        pages.set(index, svg);
      }
      return svg;
    },
    put(index: number, svg: string) {
      const previous = pages.get(index);
      if (previous !== undefined) bytes -= previous.length * 2;
      pages.delete(index);
      const size = svg.length * 2;
      if (size > MAX_CACHED_BYTES) return;
      pages.set(index, svg);
      bytes += size;
      while (pages.size > MAX_CACHED_PAGES || bytes > MAX_CACHED_BYTES) {
        const oldest = pages.keys().next().value!;
        bytes -= pages.get(oldest)!.length * 2;
        pages.delete(oldest);
      }
    },
    clear() {
      pages.clear();
      bytes = 0;
    },
  };
}
