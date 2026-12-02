import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ViewerDocument } from './engine';
import {
  createThumbnailQueue, scrollTopForThumbnail, thumbnailRowHeight, visibleThumbnailPages, type ThumbnailImages,
} from './thumbnails';

type Props = {
  doc: ViewerDocument;
  page: number;
  selectPage: (page: number) => void;
  canRender: boolean;
  open: boolean;
};

export function PageThumbnails({ doc, page, selectPage, canRender, open }: Props) {
  const scroll = useRef<HTMLElement>(null);
  const queue = useRef<ReturnType<typeof createThumbnailQueue>>(null);
  const [pages, setPages] = useState<number[]>([]);
  const [result, setResult] = useState<{ doc: ViewerDocument; images: ThumbnailImages }>();
  const images = result?.doc === doc ? result.images : undefined;

  function syncRange(pane: HTMLElement, count: number) {
    const next = visibleThumbnailPages(count, pane.scrollTop, pane.clientHeight);
    setPages(current => current.length === next.length && current.every((value, index) => value === next[index])
      ? current
      : next);
  }

  useLayoutEffect(() => {
    const pane = scroll.current!;
    if (open) pane.scrollTop = scrollTopForThumbnail(page, pane.scrollTop, pane.clientHeight);
    syncRange(pane, doc.pageCount);
  }, [doc, page, open]);

  useEffect(() => {
    const pane = scroll.current!;
    const observer = new ResizeObserver(() => syncRange(pane, doc.pageCount));
    observer.observe(pane);
    return () => observer.disconnect();
  }, [doc]);

  useEffect(() => {
    const next = createThumbnailQueue(doc.renderPage, images => setResult({ doc, images }));
    queue.current = next;
    return () => next.dispose();
  }, [doc]);

  useEffect(() => queue.current?.update(open ? pages : [], open && canRender), [doc, pages, canRender, open]);

  return <nav
    id="page-thumbnails"
    aria-label="쪽 미리보기"
    className="page-thumbnails"
    ref={scroll}
    onScroll={event => syncRange(event.currentTarget, doc.pageCount)}
    hidden={!open}
  >
    <ol style={{ height: doc.pageCount * thumbnailRowHeight }}>
      {pages.filter(index => index < doc.pageCount).map(index => {
        const url = images?.get(index);
        return <li key={index} style={{ top: index * thumbnailRowHeight, height: thumbnailRowHeight }}>
          <button type="button" className="thumbnail-button" aria-label={`${index + 1}쪽으로 이동`}
            aria-current={index === page ? 'page' : undefined} onClick={() => selectPage(index)}>
            <span className="thumbnail-image">
              {url && <img src={url} alt="" draggable={false} onError={event => { event.currentTarget.hidden = true; }} />}
              {url === null && <small>미리보기 없음</small>}
            </span>
            <span>{index + 1}쪽</span>
          </button>
        </li>;
      })}
    </ol>
  </nav>;
}
