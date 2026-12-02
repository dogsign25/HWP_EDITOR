import init from '@rhwp/core';
import wasmUrl from '@rhwp/core/rhwp_bg.wasm?url';
import { inspectDocument } from './package';
import { MAX_SVG_LENGTH, type Reply, type Request, type Result } from './limits';
import { openPaginatedDocument } from './pagination';

let document: ReturnType<typeof openPaginatedDocument> | undefined;

async function handle(request: Request): Promise<Result> {
  if (request.kind === 'open') {
    const bytes = new Uint8Array(await request.file.arrayBuffer());
    const format = inspectDocument(bytes);
    const context = new OffscreenCanvas(1, 1).getContext('2d');
    if (!context) throw new Error('글자 폭을 측정할 수 없습니다.');
    let currentFont = '';
    Object.assign(globalThis, {
      measureTextWidth(font: string, text: string) {
        if (currentFont !== font) {
          context.font = font;
          currentFont = font;
        }
        return context.measureText(text).width;
      },
    });
    await init({ module_or_path: wasmUrl });
    document?.close();
    document = undefined;
    document = openPaginatedDocument(bytes);
    return { format, pageCount: document.pageCount };
  }
  if (!document) {
    throw new Error('문서에 해당 쪽이 없습니다.');
  }
  const svg = document.renderPage(request.index);
  if (svg.length > MAX_SVG_LENGTH) throw new Error('이 쪽은 렌더링 결과 크기 제한을 초과했습니다.');
  // WebKitGTK can reuse a stale data-URL image after a different SVG page is unloaded.
  // Distinguish each rendered page without changing the embedded image bytes.
  const imageScope = crypto.getRandomValues(new Uint32Array(4)).join('-');
  return svg.replace(
    /(<image\b[^>]*?\s(?:xlink:)?href="data:image\/[\w.+-]+)(;base64,)/g,
    `$1;openhwp-page=${imageScope}$2`,
  );
}

self.onmessage = async ({ data }: MessageEvent<{id: number; request: Request}>) => {
  let reply: Reply;
  try {
    reply = { id: data.id, result: await handle(data.request) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const detail = message.includes('비밀번호가 필요한 암호 문서')
      ? '암호가 설정된 문서는 현재 열 수 없습니다.'
      : message.slice(0, 400);
    reply = { id: data.id, error: detail };
  }
  self.postMessage(reply);
};
