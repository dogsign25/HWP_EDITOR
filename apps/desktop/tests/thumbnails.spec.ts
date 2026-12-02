import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { createThumbnailQueue, scrollTopForThumbnail, thumbnailRowHeight, visibleThumbnailPages } from '../src/thumbnails';

const fixture = (extension: string) => fileURLToPath(new URL(
  `../../../tests/fixtures/two-pages.${extension}`, import.meta.url,
));

test('썸네일 범위는 스크롤 위치를 따라가며 마지막 쪽을 넘지 않는다', () => {
  const row = thumbnailRowHeight;
  expect(visibleThumbnailPages(10_000, 0, 0)).toEqual([]);
  expect(visibleThumbnailPages(10_000, 0, row * 3)).toEqual([0, 1, 2, 3]);
  expect(visibleThumbnailPages(10_000, row * 9997, row * 3)).toEqual([9996, 9997, 9998, 9999]);
  expect(scrollTopForThumbnail(4, row * 3, row * 3)).toBe(row * 3);
  expect(scrollTopForThumbnail(8, row * 3, row * 3)).toBe(row * 6);
  expect(scrollTopForThumbnail(2, row * 3, row * 3)).toBe(row * 2);
});

test('썸네일 작업은 직렬로 처리하고 지난 결과와 이미지 URL을 해제한다', async () => {
  const requested: number[] = [];
  const complete = new Map<number, (svg: string) => void>();
  let images: ReadonlyMap<number, string | null> = new Map();
  const queue = createThumbnailQueue(index => {
    requested.push(index);
    return new Promise(resolve => complete.set(index, resolve));
  }, result => { images = result; });

  queue.update([0, 1], false);
  expect(requested).toEqual([]);
  queue.update([0, 1], true);
  queue.update([8, 9], true);
  expect(requested).toEqual([0]);
  complete.get(0)!('offscreen');
  await Promise.resolve();
  expect(requested).toEqual([0, 8]);
  expect(images.size).toBe(0);

  complete.get(8)!('<svg />');
  await Promise.resolve();
  expect(requested).toEqual([0, 8, 9]);
  const url = images.get(8)!;
  expect(await (await fetch(url)).text()).toBe('<svg />');

  queue.update([9], false);
  expect(images.has(8)).toBe(false);
  await expect(fetch(url)).rejects.toThrow();
  queue.dispose();
  complete.get(9)!('closed');
  await Promise.resolve();
  expect(images.size).toBe(0);
});

for (const extension of ['hwp', 'hwpx']) {
  test(`${extension} 실제 페이지 그림으로 썸네일을 생성하고 해당 쪽으로 이동한다`, async ({ page }) => {
    const file = `two-pages.${extension}`;
    const path = fixture(extension);
    const original = readFileSync(path);
    await page.goto('/');
    await page.locator('input[type=file]').setInputFiles(path);
    await expect(page.getByRole('img', { name: `${file}, 1쪽` })).toBeVisible();
    const toggle = page.getByRole('button', { name: '쪽 미리보기' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    const panel = page.getByRole('navigation', { name: '쪽 미리보기' });
    const first = panel.getByRole('button', { name: '1쪽으로 이동' });
    const second = panel.getByRole('button', { name: '2쪽으로 이동' });
    await expect(first).toHaveAttribute('aria-current', 'page');
    const thumbnail = second.locator('img');
    await expect(thumbnail).toBeVisible();
    const redPixels = await thumbnail.evaluate(async element => {
      const image = element as HTMLImageElement;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = 120;
      canvas.height = 160;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let red = 0;
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index] > 240 && pixels[index + 1] < 16 && pixels[index + 2] < 16) red++;
      }
      return red;
    });
    expect(redPixels).toBeGreaterThan(10);

    await second.click();
    const main = page.getByRole('img', { name: `${file}, 2쪽` });
    await expect(main).toBeVisible();
    await expect(second).toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: '이전 쪽' }).click();
    await expect(first).toHaveAttribute('aria-current', 'page');
    const previewUrl = await thumbnail.getAttribute('src');
    await toggle.click();
    await expect(panel).toBeHidden();
    await expect.poll(() => page.evaluate(async url => {
      try { return (await fetch(url!)).ok; } catch { return false; }
    }, previewUrl)).toBe(false);
    expect(readFileSync(path).equals(original)).toBe(true);
  });
}

test('긴 HWPX의 마지막 쪽을 탐색해도 보이는 주변 썸네일만 만든다', async ({ page }) => {
  const { default: init, HwpDocument } = await import('@rhwp/core');
  await init({ module_or_path: readFileSync(new URL('../node_modules/@rhwp/core/rhwp_bg.wasm', import.meta.url)) });
  const source = HwpDocument.createEmpty();
  let buffer: Buffer;
  try {
    source.createBlankDocument();
    const label = '쪽 미리보기 검증';
    for (let index = 0; index < 40; index++) {
      if (index) source.insertPageBreak(0, source.getParagraphCount(0) - 1, label.length);
      source.insertText(0, source.getParagraphCount(0) - 1, 0, label);
    }
    buffer = Buffer.from(source.exportHwpx());
  } finally {
    source.free();
  }

  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: '40-pages.hwpx', mimeType: 'application/zip', buffer });
  await expect(page.getByRole('img', { name: '40-pages.hwpx, 1쪽' })).toBeVisible();
  await page.getByRole('button', { name: '쪽 미리보기' }).click();
  const panel = page.getByRole('navigation', { name: '쪽 미리보기' });
  const first = panel.getByRole('button', { name: '1쪽으로 이동' });
  const last = panel.getByRole('button', { name: '40쪽으로 이동' });
  await expect(first.locator('img')).toBeVisible();
  const firstUrl = await first.locator('img').getAttribute('src');
  await expect(last).toHaveCount(0);
  await page.keyboard.press('End');
  await expect(last).toHaveAttribute('aria-current', 'page');
  await expect(last.locator('img')).toBeVisible();
  await expect(page.getByRole('img', { name: '40-pages.hwpx, 40쪽' })).toBeVisible();
  await expect(first).toHaveCount(0);
  await expect.poll(() => page.evaluate(async url => {
    try { return (await fetch(url!)).ok; } catch { return false; }
  }, firstUrl)).toBe(false);
  expect(await panel.getByRole('button').count()).toBeLessThan(10);
});
