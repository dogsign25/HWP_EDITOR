import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { openDocument, type ViewerDocument } from './engine';
import { getDroppedDocument, readNativeDrop, type NativeDropEvent } from './fileDrop';
import { Reader } from './Reader';
import rhwpLicense from '@rhwp/core/LICENSE?raw';

function fileSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function OpenButton({ open, primary = false }: { open: () => void; primary?: boolean }) {
  return <button className={primary ? 'open-button primary' : 'open-button'} autoFocus={primary} onClick={open}>
    <span className="folder-icon" aria-hidden="true" /> 파일 열기
  </button>;
}

function Welcome({ open }: { open: () => void }) {
  return <section className="welcome" aria-labelledby="welcome-title">
    <div className="folder-art" aria-hidden="true">
      <div className="folder-shadow" />
      <div className="folder-back" />
      <div className="art-sheet sheet-back" />
      <div className="art-sheet sheet-face"><i /><i /><i /></div>
      <div className="folder-face"><span /></div>
    </div>
    <h1 id="welcome-title">한글 문서 열기</h1>
    <p>이 기기에 있는 HWP 또는 HWPX 파일을 선택하거나 이 창에 끌어다 놓으세요.</p>
    <OpenButton open={open} primary />
  </section>;
}

export function App() {
  const [doc, setDoc] = useState<ViewerDocument | null>(null);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const dragTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fileInput = useRef<HTMLInputElement>(null);
  const about = useRef<HTMLDialogElement>(null);
  const info = useRef<HTMLDialogElement>(null);
  const job = useRef<AbortController | null>(null);
  const open = useCallback(() => fileInput.current?.click(), []);

  useEffect(() => () => doc?.close(), [doc]);
  useEffect(() => () => {
    job.current?.abort();
    clearTimeout(dragTimer.current);
  }, []);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.isComposing || about.current?.open || info.current?.open) return;
      if ((e.ctrlKey || e.altKey || e.metaKey) && e.code === 'KeyO') {
        e.preventDefault();
        if (!e.repeat) open();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const load = useCallback(async (source: File | { id: number; name: string }) => {
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    setPending(source.name);
    setError('');
    try {
      const file = source instanceof File ? source : await readNativeDrop(source.id, source.name);
      const next = await openDocument(file, controller.signal);
      if (controller.signal.aborted) {
        next.close();
        return;
      }
      setPage(0);
      setDoc(next);
    } catch (cause) {
      if (!controller.signal.aborted) {
        const message = cause instanceof Error ? cause.message : String(cause);
        setError(`‘${source.name}’ 파일을 열 수 없습니다. ${message}`);
      }
    } finally {
      if (job.current === controller) {
        setPending('');
        job.current = null;
      }
    }
  }, []);

  useEffect(() => {
    if (!window.__TAURI__) return;
    function handleNativeDrop(event: Event) {
      const details = (event as CustomEvent<NativeDropEvent>).detail;
      setDragging(details.kind === 'enter' && !about.current?.open && !info.current?.open);
      if (about.current?.open || info.current?.open) return;
      if (details.kind === 'drop') void load(details);
      if (details.kind === 'error') setError(details.message);
    }
    window.addEventListener('openhwp-native-drop', handleNativeDrop);
    return () => window.removeEventListener('openhwp-native-drop', handleNativeDrop);
  }, [load]);

  function cancel() {
    job.current?.abort();
    job.current = null;
    setPending('');
  }

  function closeDocument() {
    cancel();
    setDoc(null);
    setPage(0);
    setError('');
  }

  function dragEnter(event: DragEvent<HTMLElement>) {
    if (window.__TAURI__ || !event.dataTransfer.types.includes('Files') || about.current?.open || info.current?.open) return;
    event.preventDefault();
    dragDepth.current++;
    showDropHint();
  }

  function dragOver(event: DragEvent<HTMLElement>) {
    if (!dragDepth.current) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    showDropHint();
  }

  function dragLeave() {
    if (dragDepth.current && --dragDepth.current === 0) clearDropHint();
  }

  function clearDropHint() {
    clearTimeout(dragTimer.current);
    dragDepth.current = 0;
    setDragging(false);
  }

  function showDropHint() {
    setDragging(true);
    clearTimeout(dragTimer.current);
    // A drag can be cancelled by the source without a final leave event.
    dragTimer.current = setTimeout(clearDropHint, 1200);
  }

  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    if (window.__TAURI__) return;
    clearDropHint();
    if (about.current?.open || info.current?.open) return;

    try {
      const file = getDroppedDocument(event.dataTransfer);
      if (file) void load(file);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return <main className="workspace" onDragEnter={dragEnter} onDragOver={dragOver} onDragLeave={dragLeave} onDrop={drop}>
    <header className="masthead">
      <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>OpenHWP <span className="brand-role">Editor</span></div>
      <div className="header-actions">
        {doc && <>
          <OpenButton open={open} />
          <button className="help-button" onClick={closeDocument}>파일 닫기</button>
        </>}
        <button className="help-button" onClick={() => about.current?.showModal()}><span className="info-icon" aria-hidden="true">?</span> 도움말</button>
      </div>
      <input ref={fileInput} type="file" className="file-input" aria-label="한글 문서 선택" accept=".hwp,.hwpx" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void load(file);
      }} />
    </header>

    {pending && <div className="notice busy"><span role="status">{pending} 여는 중…</span><button onClick={cancel}>취소</button></div>}
    {error && <div className="notice error"><span role="alert">{error}</span><button onClick={() => setError('')} aria-label="오류 알림 닫기">닫기</button></div>}

    {doc ? <Reader doc={doc} page={page} setPage={setPage} info={() => info.current?.showModal()} /> : <Welcome open={open} />}

    <footer className="statusbar">
      <span><i className="status-dot" />{doc ? '읽기 전용' : '열린 문서 없음'}</span>
      {doc ? <span>{doc.format}<i className="divider" />{page + 1} / {doc.pageCount}쪽</span> : <span>HWP · HWPX</span>}
    </footer>

    {dragging && <div className="drop-overlay" aria-hidden="true">여기에 문서 파일을 놓으세요</div>}

    <dialog ref={about} aria-labelledby="help-title">
      <div className="dialog-head"><h2 id="help-title">도움말</h2><form method="dialog"><button className="close-button" aria-label="도움말 닫기">×</button></form></div>
      <div className="dialog-body">
        <h3>키보드 단축키</h3>
        <dl className="shortcut-list">
          <div><dt>파일 열기</dt><dd><kbd>Alt</kbd> + <kbd>O</kbd></dd></div>
          <div><dt>이전 쪽 · 다음 쪽</dt><dd><kbd>←</kbd> <kbd>→</kbd></dd></div>
          <div><dt>첫 쪽 · 마지막 쪽</dt><dd><kbd>Home</kbd> <kbd>End</kbd></dd></div>
        </dl>
        <h3>OpenHWP Editor</h3>
        <p>본 제품은 한컴의 HWP 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.</p>
        <details><summary>rhwp 엔진 라이선스</summary><pre className="license">{rhwpLicense}</pre></details>
      </div>
    </dialog>
    <dialog ref={info} aria-labelledby="info-title">
      <div className="dialog-head"><h2 id="info-title">문서 정보</h2><form method="dialog"><button className="close-button" aria-label="문서 정보 닫기">×</button></form></div>
      {doc && <dl className="file-details">
        <div><dt>파일 이름</dt><dd>{doc.filename}</dd></div>
        <div><dt>문서 형식</dt><dd>{doc.format}</dd></div>
        <div><dt>파일 크기</dt><dd>{fileSize(doc.size)}</dd></div>
        <div><dt>전체 쪽 수</dt><dd>{doc.pageCount}쪽</dd></div>
      </dl>}
    </dialog>
  </main>;
}
