export function createPageImageUrl(svg: string): string {
  // WebKitGTK can retain stale decoded data images across different SVG objects.
  // Give each display its own image identity even when its page SVG is cached.
  const scope = crypto.getRandomValues(new Uint32Array(4)).join('-');
  const display = svg.replace(
    /(<image\b[^>]*?\s(?:xlink:)?href="data:image\/[\w.+-]+)/g,
    `$1;openhwp-display=${scope}`,
  );
  return URL.createObjectURL(new Blob([display], { type: 'image/svg+xml' }));
}
