import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';

function fixture(name: string) {
  return fileURLToPath(new URL(`../../../tests/fixtures/${name}`, import.meta.url));
}

for (const extension of ['hwp', 'hwpx']) {
  test(`${extension} 실제 파일 선택, 두 쪽 렌더링, 정보와 배율`, async ({ page }) => {
    await page.goto('/');
    const file = `two-pages.${extension}`;
    const dialog = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '파일 열기' }).click();
    await (await dialog).setFiles(fixture(file));
    const first = page.getByRole('img', { name: `${file}, 1쪽` });
    await expect(first).toBeVisible();
    const firstPage = await first.evaluate(async element => {
      const svg = await (await fetch((element as HTMLImageElement).src)).text();
      return new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement.textContent?.replace(/\s/g, '');
    });
    expect(firstPage).toContain('문서열람검증');

    await page.getByRole('button', { name: '다음 쪽' }).click();
    const second = page.getByRole('img', { name: `${file}, 2쪽` });
    await expect(second).toBeVisible();
    const content = await second.evaluate(async element => {
      const svg = await (await fetch((element as HTMLImageElement).src)).text();
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      // Check the decoded screen image too. A broken embedded PNG can still produce an SVG image node.
      const image = element as HTMLImageElement;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let redPixels = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] > 240 && pixels[i + 1] < 16 && pixels[i + 2] < 16 && pixels[i + 3] > 240) redPixels++;
      }
      return { text: doc.documentElement.textContent?.replace(/\s/g, ''), redPixels };
    });
    expect(content.text).toContain('두번째쪽');
    for (const cell of ['항목', '결과', '표내용', '정상']) expect(content.text).toContain(cell);
    expect(content.redPixels).toBeGreaterThan(100);
    await page.getByRole('button', { name: '문서 정보' }).click();
    await expect(page.getByRole('dialog')).toContainText(extension.toUpperCase());
    await expect(page.getByRole('dialog')).toContainText('2쪽');
    await page.keyboard.press('Escape');

    const zoom = page.getByRole('combobox', { name: '화면 배율' });
    await zoom.selectOption('100');
    const widthAt100 = await second.evaluate(img => img.getBoundingClientRect().width);
    await zoom.selectOption('150');
    await expect.poll(() => second.evaluate(img => img.getBoundingClientRect().width)).toBeCloseTo(widthAt100 * 1.5, 0);
    await zoom.selectOption('page');
    await page.getByRole('textbox', { name: '쪽 번호' }).fill('1');
    await page.getByRole('textbox', { name: '쪽 번호' }).press('Enter');
    await expect(first).toBeVisible();
  });
}

test('열기 실패 뒤에도 열린 문서 유지, 도움말과 키보드 열기', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '도움말' }).click();
  await expect(page.getByRole('dialog')).toContainText('한컴');
  await page.keyboard.press('Escape');
  const dialog = page.waitForEvent('filechooser');
  await page.keyboard.press('Alt+o');
  await (await dialog).setFiles(fixture('two-pages.hwp'));
  const first = page.getByRole('img', { name: 'two-pages.hwp, 1쪽' });
  await expect(first).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({
    name: '잘못된 파일.hwpx', mimeType: 'application/octet-stream', buffer: Buffer.from('다른 형식')
  });
  await expect(page.getByRole('alert')).toContainText('파일을 열 수 없습니다.');
  await expect(first).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('img', { name: 'two-pages.hwp, 2쪽' })).toBeVisible();
});
