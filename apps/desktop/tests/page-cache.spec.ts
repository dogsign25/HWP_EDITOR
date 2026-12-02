import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { createPageCache } from '../src/engine/pageCache';
import { openDocument } from '../src/engine';

test('페이지 수와 문자열 크기를 제한하며 최근 사용한 페이지를 유지한다', () => {
  const cache = createPageCache();
  for (let i = 0; i < 8; i++) cache.put(i, String(i));
  expect(cache.get(0)).toBe('0');
  cache.put(8, '8');
  expect(cache.get(1)).toBeUndefined();
  expect(cache.get(0)).toBe('0');
  const large = '가'.repeat(8 * 1024 * 1024);
  cache.put(9, large);
  cache.put(10, large);
  expect(cache.get(0)).toBeUndefined();
  expect(cache.get(9)).toBe(large);
  cache.put(11, 'x');
  expect(cache.get(10)).toBeUndefined();
  cache.put(12, large + large + '초과');
  expect(cache.get(12)).toBeUndefined();
  cache.clear();
  expect(cache.get(9)).toBeUndefined();
});

test('동시 요청을 합치고 실패는 재시도하며 닫은 문서는 캐시 접근을 거부한다', async () => {
  type Message = { id: number; request: { kind: string; index: number } };
  const tasks: Message[] = [];
  let worker: TestWorker;
  class TestWorker {
    onmessage?: (message: { data: unknown }) => void;
    constructor() { worker = this; }
    postMessage(message: Message) {
      if (message.request.kind === 'open') this.onmessage?.({ data: { id: message.id, result: { format: 'HWP', pageCount: 2 } } });
      else tasks.push(message);
    }
    terminate() {}
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: TestWorker });
  const doc = await openDocument(new File(['x'], 'cache.hwp'));
  try {
    const first = doc.renderPage(0);
    const second = doc.renderPage(0);
    expect(tasks.length).toBe(1);
    worker!.onmessage?.({ data: { id: tasks[0].id, result: '<svg>0</svg>' } });
    expect(await first).toBe(await second);
    expect(await doc.renderPage(0)).toBe('<svg>0</svg>');
    expect(tasks.length).toBe(1);
    const failed = doc.renderPage(1);
    worker!.onmessage?.({ data: { id: tasks[1].id, error: '일시 오류' } });
    await expect(failed).rejects.toThrow('일시 오류');
    const retry = doc.renderPage(1);
    expect(tasks.length).toBe(3);
    worker!.onmessage?.({ data: { id: tasks[2].id, result: '<svg>1</svg>' } });
    await retry;
    doc.close();
    await expect(doc.renderPage(0)).rejects.toThrow('닫혔습니다');
  } finally {
    doc.close();
    if (original) Object.defineProperty(globalThis, 'Worker', original);
    else Reflect.deleteProperty(globalThis, 'Worker');
  }
});

for (const ext of ['hwp', 'hwpx']) {
  test(`${ext} 본문과 썸네일의 렌더링을 재사용하고 새 문서는 독립적으로 연다`, async ({ page }) => {
    await page.addInitScript(() => {
      const requests: number[] = [];
      Object.assign(window, { renderedPages: requests });
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function(message: { request?: { kind: string; index: number } }) {
        if (message.request?.kind === 'render') requests.push(message.request.index);
        return post.call(this, message);
      };
    });
    const path = fileURLToPath(new URL(`../../../tests/fixtures/two-pages.${ext}`, import.meta.url));
    const original = readFileSync(path);
    const counts = () => page.evaluate(() => (window as unknown as { renderedPages: number[] }).renderedPages);
    await page.goto('/');
    await page.locator('input[type=file]').setInputFiles(path);
    await expect(page.getByRole('img', { name: `two-pages.${ext}, 1쪽` })).toBeVisible();
    await page.getByRole('button', { name: '다음 쪽' }).click();
    await expect(page.getByRole('img', { name: `two-pages.${ext}, 2쪽` })).toBeVisible();
    await page.getByRole('button', { name: '이전 쪽' }).click();
    await expect(page.getByRole('img', { name: `two-pages.${ext}, 1쪽` })).toBeVisible();
    await page.getByRole('button', { name: '쪽 미리보기' }).click();
    await expect(page.getByRole('button', { name: '2쪽으로 이동' }).locator('img')).toBeVisible();
    expect(await counts()).toEqual([0, 1]);
    await page.getByRole('button', { name: '2쪽으로 이동' }).click();
    await expect(page.getByRole('img', { name: `two-pages.${ext}, 2쪽` })).toBeVisible();
    expect(await counts()).toEqual([0, 1]);
    await page.getByRole('button', { name: '파일 닫기' }).click();
    await page.locator('input[type=file]').setInputFiles(path);
    await expect(page.getByRole('img', { name: `two-pages.${ext}, 1쪽` })).toBeVisible();
    expect((await counts()).filter(index => index === 0)).toHaveLength(2);
    expect(readFileSync(path).equals(original)).toBe(true);
  });
}
