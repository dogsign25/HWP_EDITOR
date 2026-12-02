import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { openDocument } from '../src/engine/index';

const fixture = (ext: string) => fileURLToPath(new URL(`../../../tests/fixtures/two-pages.${ext}`, import.meta.url));

test('닫힌 문서 핸들은 진행 중인 요청과 이후 요청을 거부하고 worker를 한 번만 종료한다', async () => {
  let terminations = 0;
  class TestWorker {
    onmessage?: (message: { data: unknown }) => void;
    postMessage(message: { id: number; request: { kind: string } }) {
      if (message.request.kind === 'open') {
        this.onmessage?.({ data: { id: message.id, result: { format: 'HWP', pageCount: 1 } } });
      }
    }
    terminate() { terminations++; }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'Worker', { configurable: true, value: TestWorker });
  try {
    const doc = await openDocument(new File(['x'], 'unit.hwp'));
    const pending = doc.renderPage(0);
    doc.close();
    doc.close();
    await expect(pending).rejects.toThrow('닫혔습니다');
    await expect(doc.renderPage(0)).rejects.toThrow('닫혔습니다');
    expect(terminations).toBe(1);
  } finally {
    if (original) Object.defineProperty(globalThis, 'Worker', original);
    else Reflect.deleteProperty(globalThis, 'Worker');
  }
});

for (const format of ['hwp', 'hwpx']) {
  test(`${format}의 두 번째 쪽에서 파일을 닫고 같은 원본을 첫 쪽부터 다시 연다`, async ({ page }) => {
    const path = fixture(format);
    const original = readFileSync(path);
    await page.goto('/');
    const input = page.locator('input[type=file]');
    await input.setInputFiles(path);
    await page.getByRole('button', { name: '다음 쪽' }).click();
    const image = page.getByRole('img', { name: `two-pages.${format}, 2쪽` });
    await expect(image).toBeVisible();
    const oldUrl = await image.getAttribute('src');
    expect(page.workers()).toHaveLength(1);
    const stopped = page.workers()[0].waitForEvent('close');
    await page.getByRole('button', { name: '파일 닫기' }).click();
    await stopped;
    await expect(page.getByRole('button', { name: '파일 열기' })).toBeFocused();
    await expect(page.getByText('열린 문서 없음')).toBeVisible();
    await expect(image).toHaveCount(0);
    expect(await page.evaluate(async url => {
      try { await fetch(url!); return true; } catch { return false; }
    }, oldUrl)).toBe(false);
    await input.setInputFiles(path);
    await expect(page.getByRole('img', { name: `two-pages.${format}, 1쪽` })).toBeVisible();
    expect(readFileSync(path).equals(original)).toBe(true);
  });
}

test('교체 파일의 열기와 닫기가 겹쳐도 빈 화면을 유지한다', async ({ page }) => {
  await page.goto('/');
  const input = page.locator('input[type=file]');
  await input.setInputFiles(fixture('hwp'));
  await expect(page.getByRole('img', { name: 'two-pages.hwp, 1쪽' })).toBeVisible();
  // Issue both user actions in one event turn, before the replacement worker can reply.
  await page.evaluate(() => {
    document.addEventListener('change', () => {
      const close = [...document.querySelectorAll('button')].find(b => b.textContent === '파일 닫기');
      close!.click();
    }, { once: true });
  });
  await input.setInputFiles(fixture('hwpx'));
  await expect(page.getByText('열린 문서 없음')).toBeVisible();
  await expect.poll(() => page.workers().length).toBe(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '취소' })).toHaveCount(0);
});
