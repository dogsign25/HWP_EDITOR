import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { getDroppedDocument } from '../src/fileDrop';

const fixture = (extension: string) => fileURLToPath(new URL(
  `../../../tests/fixtures/two-pages.${extension}`, import.meta.url,
));

test('드롭은 로컬 파일 한 개만 받는다', () => {
  const file = new File(['test'], '문서.hwp');
  const transfer = (types: string[], files: File[], items: Partial<DataTransferItem>[] = []) =>
    ({ types, files, items }) as Pick<DataTransfer, 'types' | 'files' | 'items'>;

  expect(getDroppedDocument(transfer(['Files', 'text/uri-list'], [file]))).toBe(file);
  expect(getDroppedDocument(transfer(['text/uri-list'], []))).toBeNull();
  expect(() => getDroppedDocument(transfer(['Files'], [file, file]))).toThrow('하나만');
  expect(() => getDroppedDocument(transfer(['Files'], []))).toThrow('로컬 파일');
  const directory = { isDirectory: true } as FileSystemEntry;
  expect(() => getDroppedDocument(transfer(['Files'], [file], [
    { kind: 'file', webkitGetAsEntry: () => directory },
  ]))).toThrow('폴더');
});

async function dragFiles(page: Page, files: string[], finish: 'drop' | 'dragCancel' = 'drop') {
  const session = await page.context().newCDPSession(page);
  try {
    const data = { items: [], files, dragOperationsMask: 1 };
    const location = { x: 280, y: 285 };
    for (const type of ['dragEnter', 'dragOver'] as const) {
      await session.send('Input.dispatchDragEvent', { type, ...location, data });
    }
    const hint = page.getByText('여기에 문서 파일을 놓으세요');
    await expect(hint).toBeVisible();
    await session.send('Input.dispatchDragEvent', { type: finish, ...location, data });
    await expect(hint).toHaveCount(0);
  } finally {
    await session.detach();
  }
}

test('실제 HWP와 HWPX를 드롭해 열고 바꿔 읽는다', async ({ page }) => {
  const hwp = fixture('hwp');
  const hwpx = fixture('hwpx');
  const originals = [readFileSync(hwp), readFileSync(hwpx)];
  await page.goto('/');
  await dragFiles(page, [hwp]);
  await expect(page.getByRole('img', { name: 'two-pages.hwp, 1쪽' })).toBeVisible();
  await page.getByRole('button', { name: '다음 쪽' }).click();
  await expect(page.getByRole('img', { name: 'two-pages.hwp, 2쪽' })).toBeVisible();

  await dragFiles(page, [hwpx]);
  const first = page.getByRole('img', { name: 'two-pages.hwpx, 1쪽' });
  await expect(first).toBeVisible();
  expect(await first.evaluate(async image => {
    await (image as HTMLImageElement).decode();
    return (image as HTMLImageElement).naturalWidth;
  })).toBeGreaterThan(0);
  expect(readFileSync(hwp).equals(originals[0])).toBe(true);
  expect(readFileSync(hwpx).equals(originals[1])).toBe(true);
});

test('여러 파일·잘못된 파일·URL을 놓거나 드래그를 취소해도 현재 문서는 유지한다', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles(fixture('hwp'));
  const original = page.getByRole('img', { name: 'two-pages.hwp, 1쪽' });
  await expect(original).toBeVisible();

  await dragFiles(page, [fixture('hwp'), fixture('hwpx')]);
  await expect(page.getByRole('alert')).toContainText('하나만');
  await expect(original).toBeVisible();

  const workspace = page.locator('.workspace');
  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['invalid'], '손상.hwpx'));
    return data;
  });
  await workspace.dispatchEvent('drop', { dataTransfer, cancelable: true, bubbles: true });
  await expect(page.getByRole('alert')).toContainText('파일을 열 수 없습니다.');
  await expect(original).toBeVisible();

  await page.getByRole('button', { name: '오류 알림 닫기' }).click();
  await dragFiles(page, [fixture('hwpx')], 'dragCancel');
  const prevented = await workspace.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/uri-list', 'https://example.invalid/document.hwp');
    return !element.dispatchEvent(new DragEvent('drop', { dataTransfer: data, cancelable: true, bubbles: true }));
  });
  expect(prevented).toBe(true);
  await expect(original).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
