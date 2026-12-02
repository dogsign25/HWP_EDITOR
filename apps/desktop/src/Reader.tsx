import { useEffect, useRef, useState } from 'react';
import type { ViewerDocument } from './engine';
import { PageThumbnails } from './PageThumbnails';
import { createPageImageUrl } from './pageImage';

type ReaderProps = { doc: ViewerDocument; page: number; setPage: (page: number) => void; info: () => void };
type PageImage = { url: string; doc: ViewerDocument; page: number };
const zoomLevels = [25, 50, 75, 100, 125, 150, 200, 300, 400];

export function Reader({ doc, page, setPage, info }: ReaderProps) {
  const [zoom, setZoom] = useState('width');
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [image, setImage] = useState<PageImage | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [entry, setEntry] = useState(String(page + 1));
  const [size, setSize] = useState<{width: number; height: number} | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const current = image?.doc === doc && image.page === page ? image : null;

  useEffect(() => { setEntry(String(page + 1)); }, [doc, page]);
  useEffect(() => {
    let live = true;
    let url: string | undefined;
    setError('');
    setSize(null);
    viewport.current?.scrollTo(0, 0);
    void doc.renderPage(page).then(svg => {
      if (!live) return;
      url = createPageImageUrl(svg);
      setImage({ doc, page, url });
    }).catch(cause => {
      if (live) setError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc, page, retry]);

  useEffect(() => {
    function navigate(e: KeyboardEvent) {
      if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || document.querySelector('dialog[open]')) return;
      if (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable=true]')) return;
      const targets: Record<string, number> = { ArrowLeft: page - 1, ArrowRight: page + 1, Home: 0, End: doc.pageCount - 1 };
      if (e.key in targets) {
        e.preventDefault();
        setPage(Math.min(doc.pageCount - 1, Math.max(0, targets[e.key])));
      }
    }
    window.addEventListener('keydown', navigate);
    return () => window.removeEventListener('keydown', navigate);
  }, [doc, page, setPage]);

  function jump() {
    const num = Number(entry);
    if (Number.isInteger(num) && num >= 1 && num <= doc.pageCount) setPage(num - 1);
    else setEntry(String(page + 1));
  }

  const variableWidth = zoom === 'width';
  const pageWidth = !variableWidth && size
    ? zoom === 'page' ? `min(100cqw, ${100 * size.width / size.height}cqh)` : size.width * Number(zoom) / 100
    : undefined;
  return <section className="reader" aria-label="문서 보기">
    <div className="reader-toolbar">
      <div className="doc-heading">
        <span className="format-label">{doc.format}</span>
        <h1 title={doc.filename}>{doc.filename}</h1>
        <button className="tool-button" aria-label="문서 정보" title="문서 정보" onClick={info}><span className="info-icon" aria-hidden="true">i</span></button>
      </div>
      <div className="reading-tools">
        <button type="button" className="thumbnails-toggle" aria-expanded={showThumbnails} aria-controls="page-thumbnails"
          onClick={() => setShowThumbnails(value => !value)}>쪽 미리보기</button>
        <nav aria-label="쪽 이동" className="page-controls">
          <button className="tool-button" aria-label="이전 쪽" title="이전 쪽 (←)" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
          <form onSubmit={e => { e.preventDefault(); jump(); }}><input aria-label="쪽 번호" inputMode="numeric" value={entry} onChange={e => setEntry(e.target.value)} onFocus={e => e.target.select()} onBlur={jump} /></form>
          <span className="page-total">/ {doc.pageCount}</span>
          <button className="tool-button" aria-label="다음 쪽" title="다음 쪽 (→)" disabled={page >= doc.pageCount - 1} onClick={() => setPage(page + 1)}>›</button>
        </nav>
        <i className="divider" />
        <select aria-label="화면 배율" value={zoom} onChange={e => setZoom(e.target.value)}>
          <option value="width">쪽 너비 맞춤</option><option value="page">쪽 전체 맞춤</option>
          {zoomLevels.map(level => <option key={level} value={level}>{level}%</option>)}
        </select>
      </div>
    </div>
    <div className="reader-content">
      <PageThumbnails doc={doc} page={page} selectPage={setPage} canRender={Boolean(current || error)} open={showThumbnails} />
      <div ref={viewport} className="page-viewport" tabIndex={0} aria-label="문서 쪽 보기" aria-busy={!current && !error}>
        {error ? <div className="page-feedback" role="alert"><strong>쪽을 표시할 수 없습니다.</strong><p>{error}</p><button onClick={() => { setImage(null); setRetry(value => value + 1); }}>다시 시도</button></div>
        : current ? <img className={`document-page ${variableWidth ? 'fit-width' : zoom === 'page' ? 'fit-page' : ''}`} src={current.url} alt={`${doc.filename}, ${page + 1}쪽`}
          style={{ width: pageWidth }} onLoad={e => {
            setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight });
          }} onError={() => setError('쪽 이미지 형식을 확인할 수 없습니다.')} />
        : <div className="page-feedback" role="status">{page + 1}쪽 불러오는 중…</div>}
      </div>
    </div>
  </section>;
}
