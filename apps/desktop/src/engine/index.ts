import { checkFileSize, REQUEST_TIMEOUT_MS, type Format, type Reply, type Request, type Result } from './limits';
import { createPageCache } from './pageCache';

export interface ViewerDocument {
  filename: string;
  size: number;
  format: Format;
  pageCount: number;
  renderPage(index: number): Promise<string>;
  close(): void;
}

export async function openDocument(file: File, signal?: AbortSignal): Promise<ViewerDocument> {
  checkFileSize(file.size);
  signal?.throwIfAborted();
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  let closed = false;
  let sequence = 0;
  const pages = createPageCache();
  const renders = new Map<number, Promise<string>>();
  const pending = new Map<number, {
    resolve: (value: Result) => void;
    reject: (reason: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }>();

  function stop(reason: Error) {
    if (closed) return;
    closed = true;
    worker.terminate();
    signal?.removeEventListener('abort', abort);
    for (const task of pending.values()) {
      clearTimeout(task.timer);
      task.reject(reason);
    }
    pending.clear();
    pages.clear();
    renders.clear();
  }
  function abort() { stop(new DOMException('문서 열기를 취소했습니다.', 'AbortError')); }
  signal?.addEventListener('abort', abort, { once: true });

  worker.onmessage = ({ data }: MessageEvent<Reply>) => {
    const task = pending.get(data.id);
    if (!task) return;
    clearTimeout(task.timer);
    pending.delete(data.id);
    if ('error' in data) task.reject(new Error(data.error));
    else task.resolve(data.result);
  };
  worker.onerror = () => stop(new Error('문서 엔진을 실행할 수 없습니다.'));
  worker.onmessageerror = () => stop(new Error('문서 엔진의 응답을 읽을 수 없습니다.'));

  function call(request: Request): Promise<Result> {
    if (closed) return Promise.reject(new Error('문서가 닫혔습니다.'));
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => stop(new Error('문서 처리 제한 시간(30초)을 초과했습니다.')), REQUEST_TIMEOUT_MS);
      pending.set(id, { resolve, reject, timer });
      try {
        worker.postMessage({ id, request });
      } catch {
        stop(new Error('문서 데이터를 엔진에 전달할 수 없습니다.'));
      }
    });
  }
  const close = () => stop(new Error('문서가 닫혔습니다.'));
  try {
    const result = await call({ kind: 'open', file });
    if (typeof result === 'string') throw new Error('잘못된 문서 정보입니다.');
    return {
      ...result,
      filename: file.name,
      size: file.size,
      close,
      async renderPage(index) {
        if (closed) throw new Error('문서가 닫혔습니다.');
        const cached = pages.get(index);
        if (cached !== undefined) return cached;
        const current = renders.get(index);
        if (current) return current;
        const render = call({ kind: 'render', index }).then(page => {
          if (typeof page !== 'string') throw new Error('잘못된 쪽 데이터입니다.');
          if (closed) throw new Error('문서가 닫혔습니다.');
          pages.put(index, page);
          return page;
        }).finally(() => renders.delete(index));
        renders.set(index, render);
        return render;
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
