import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import init, { HwpDocument } from '@rhwp/core';
import { expect, test } from '@playwright/test';
import { checkPageCount, openPaginatedDocument } from '../src/engine/pagination';
import { MAX_PAGES } from '../src/engine/limits';

const fixture = (ext: string) => fileURLToPath(new URL(
  `../../../tests/fixtures/automatic-flow.${ext}`, import.meta.url,
));
test.beforeAll(async () => {
  await init({ module_or_path: readFileSync(new URL('../node_modules/@rhwp/core/rhwp_bg.wasm', import.meta.url)) });
});

test('자동 조판의 쪽수는 정수와 문서 한도를 만족해야 한다', () => {
  expect(checkPageCount(1)).toBe(1);
  expect(checkPageCount(MAX_PAGES)).toBe(MAX_PAGES);
  for (const count of [0, -1, 1.5, NaN, Infinity, MAX_PAGES + 1]) {
    expect(() => checkPageCount(count)).toThrow('쪽수');
  }
});

test('용지의 가용 높이를 줄이면 같은 본문이 더 많은 쪽으로 흐른다', () => {
  const document = new HwpDocument(readFileSync(fixture('hwp')));
  try {
    const original = document.pageCount();
    const page = JSON.parse(document.getPageDef(0));
    const result = JSON.parse(document.setPageDef(0, JSON.stringify({ height: 40000 })));
    expect(result.ok).toBe(true);
    expect(document.pageCount()).toBeGreaterThan(original);
    document.setPageDef(0, JSON.stringify({ height: page.height }));
    expect(document.pageCount()).toBe(original);
  } finally {
    document.free();
  }
});

for (const ext of ['hwp', 'hwpx']) {
  test(`${ext} 자동 분할은 120개 문단을 순서대로 한 번씩 표시한다`, () => {
    const document = openPaginatedDocument(readFileSync(fixture(ext)));
    try {
      expect(document.pageCount).toBeGreaterThan(1);
      const text = Array.from({ length: document.pageCount }, (_, index) =>
        document.renderPage(index).replace(/<[^>]*>/g, '').replace(/\s/g, ''),
      ).join('');
      const markers = [...text.matchAll(/자동페이지검증(\d{3})/g)].map(match => Number(match[1]));
      expect(markers).toEqual(Array.from({ length: 120 }, (_, index) => index));
      expect(() => document.renderPage(-1)).toThrow('해당 쪽');
      expect(() => document.renderPage(document.pageCount)).toThrow('해당 쪽');
      document.close();
      expect(() => document.renderPage(0)).toThrow('닫혔습니다');
    } finally {
      document.close();
    }
  });

  test(`${ext} 실제 앱에서 자동 분할의 끝 문단을 탐색하고 배율을 바꾼다`, async ({ page }) => {
    const path = fixture(ext);
    const original = readFileSync(path);
    await page.goto('/');
    await page.locator('input[type=file]').setInputFiles(path);
    await expect(page.getByRole('img', { name: `automatic-flow.${ext}, 1쪽` })).toBeVisible();
    await page.keyboard.press('End');
    const image = page.locator('img.document-page');
    await expect(image).not.toHaveAttribute('alt', `automatic-flow.${ext}, 1쪽`);
    await expect.poll(() => image.evaluate(async img => {
      const svg = await (await fetch((img as HTMLImageElement).src)).text();
      return new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement.textContent?.replace(/\s/g, '');
    })).toContain('자동페이지검증119');
    const last = await image.getAttribute('alt');
    await page.getByRole('combobox', { name: '화면 배율' }).selectOption('150');
    await expect(image).toHaveAttribute('alt', last!);
    await page.getByRole('button', { name: '쪽 미리보기' }).click();
    const selected = page.getByRole('navigation', { name: '쪽 미리보기' }).locator('[aria-current=page]');
    await expect(selected.locator('img')).toBeVisible();
    expect(readFileSync(path).equals(original)).toBe(true);
  });
}
