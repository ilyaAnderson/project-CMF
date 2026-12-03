import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import {
  beats, budParts, budsExplodeEnd, budsExplodeStart, chapters, coastEnd, steppedIndex,
  collectionReveal, handoffStart, phoneLightFadeEnd, phoneLightFadeStart, phoneLightFull, watchReveal,
} from '../showcase/chapters';
import { coastFrames, coastPortraitQuery } from './coast-frames';
import { assembleCaption, CaptionTitle, scatterCaption } from './tour-caption';

export const media = (name: string) => `material/cmf/${name}.webp`;

type Engine = typeof import('../showcase/scene');
type Scene = Awaited<ReturnType<Engine['createScene']>>;
type Mode = 'intro' | 'loading' | 'live' | 'frames';
export type TourHandle = { begin: () => void };

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)');
const chapterNames = ['Камни и волна', 'Кейс', 'Разбор', 'Phone (3)', 'Плата', 'Watch Pro'];
const accents = [.108, .223, .345, .489, .728, .91, .97];
const clamp = (value: number) => Math.max(0, Math.min(1, value));

function artwork(index: number, mobile = false) {
  const { art } = chapters[index];
  return media(index === 0 && !mobile ? art : `frame-${art}${mobile ? '-mobile' : ''}`);
}

function playAccent(context: AudioContext, index: number) {
  const now = context.currentTime;
  const note = context.createOscillator();
  const gain = context.createGain();
  note.type = 'sine';
  note.frequency.setValueAtTime([165, 302, 247, 349, 440, 196, 262][index], now);
  note.frequency.exponentialRampToValueAtTime(note.frequency.value * .76, now + .16);
  gain.gain.setValueAtTime(.001, now);
  gain.gain.exponentialRampToValueAtTime(.075, now + .016);
  gain.gain.exponentialRampToValueAtTime(.001, now + .24);
  note.connect(gain).connect(context.destination);
  note.start(now);
  note.stop(now + .25);
}

export function Tour({ ref, paused, onCollection }: { ref: Ref<TourHandle>; paused: boolean; onCollection: () => void }) {
  const [mode, setMode] = useState<Mode>(() => reducedMotion().matches ? 'frames' : 'intro');
  const [selected, setSelected] = useState(0);
  const [beatIndex, setBeat] = useState(0);
  const [loading, setLoading] = useState({ value: 0, label: 'Загрузка модели и света' });
  const [sound, setSound] = useState(false);
  const [canAnimate, setCanAnimate] = useState(() => !reducedMotion().matches);
  const [modalLoading, setModalLoading] = useState(false);
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const coastFilm = useRef<HTMLImageElement>(null);
  const [coastPoster] = useState(() => media(matchMedia(coastPortraitQuery).matches ? 'frame-coast-mobile' : 'coast'));
  const callout = useRef<SVGSVGElement>(null);
  const companion = useRef<SVGSVGElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const captionExit = useRef<HTMLDivElement>(null);
  const captionDirection = useRef<1 | -1>(undefined);
  const calloutFrame = useRef<{
    rect: DOMRect;
    marker: readonly [number, number] | undefined;
    beat: number;
    exploded: boolean;
  } | undefined>(undefined);
  const loadingDialog = useRef<HTMLDialogElement>(null);
  const framesHeading = useRef<HTMLHeadingElement>(null);
  const explicitEntry = useRef(false);
  const entryChapter = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(false);
  const modeRef = useRef<Mode>(mode);
  const pausedRef = useRef(paused);
  const pointer = useRef({ x: 0, y: 0 });
  const schedule = useRef<() => void>(() => {});

  function updateMode(next: Mode) {
    modeRef.current = next;
    setMode(next);
  }

  const goToTour = useCallback((moveFocus: boolean, chapter = 0) => {
    requestAnimationFrame(() => {
      const root = section.current;
      if (!root) return;
      if (moveFocus) {
        const heading = modeRef.current === 'frames' ? framesHeading.current : stage.current;
        heading?.focus({ preventScroll: true });
      }
      if (modeRef.current === 'live' && stage.current) {
        const pin = stage.current;
        const start = scrollY + root.getBoundingClientRect().top - parseFloat(getComputedStyle(pin).top);
        window.scrollTo({ top: start + chapters[chapter].stop * (root.offsetHeight - pin.offsetHeight), behavior: 'instant' });
      } else {
        root.scrollIntoView({ behavior: 'instant', block: 'start' });
      }
    });
  }, []);

  function begin(explicit: boolean) {
    if (modeRef.current === 'intro') {
      explicitEntry.current = explicit;
      setModalLoading(explicit);
      const next = reducedMotion().matches ? 'frames' : 'loading';
      updateMode(next);
      if (next === 'frames' && explicit) goToTour(true);
    } else if (explicit && modeRef.current === 'loading') {
      explicitEntry.current = true;
      setModalLoading(true);
    } else if (explicit) {
      goToTour(true);
    }
  }

  useImperativeHandle(ref, () => ({ begin: () => begin(true) }));

  useLayoutEffect(() => {
    if (mode === 'live' && explicitEntry.current) goToTour(true, entryChapter.current);
  }, [goToTour, mode]);

  useEffect(() => {
    let lastY = window.scrollY;
    const checkEntry = () => {
      const y = window.scrollY;
      const rect = section.current?.getBoundingClientRect();
      const header = document.querySelector('header')?.getBoundingClientRect().height ?? 70;
      if (modeRef.current === 'intro' && rect &&
        y >= lastY && rect.top <= header + 4 && rect.top > -rect.height * .34) {
        begin(false);
      }
      lastY = y;
    };
    window.addEventListener('scroll', checkEntry, { passive: true });
    requestAnimationFrame(checkEntry);
    return () => window.removeEventListener('scroll', checkEntry);
  }, []);

  function showFrames(shouldFocus: boolean) {
    const wasExplicit = modeRef.current === 'loading' && explicitEntry.current;
    updateMode('frames');
    if (shouldFocus || wasExplicit) goToTour(true);
  }

  useEffect(() => {
    const query = reducedMotion();
    const change = () => {
      setCanAnimate(!query.matches);
      if (query.matches && (modeRef.current === 'live' || modeRef.current === 'loading')) {
        const rect = section.current?.getBoundingClientRect();
        showFrames(!!rect && rect.top < innerHeight && rect.bottom > 0);
      }
    };
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    if (mode === 'loading' && modalLoading) {
      const dialog = loadingDialog.current;
      document.documentElement.classList.add('tour-loading-open');
      dialog?.showModal();
      return () => {
        dialog?.close();
        document.documentElement.classList.remove('tour-loading-open');
      };
    }
  }, [mode, modalLoading]);

  const updateCallout = useCallback(() => {
    const svg = callout.current;
    const frame = calloutFrame.current;
    if (!svg || !frame) return;
    const { rect, marker, beat, exploded } = frame;
    const activeCopy = copy.current;
    const copyMatches = activeCopy?.dataset.beat === String(beat);
    if (!marker || !copyMatches || (rect.width <= 620 && !exploded)) {
      svg.setAttribute('data-visible', 'false');
      return;
    }

    const [x, y] = marker;
    let leader = `M ${rect.width * .23} ${rect.height * .69} H ${Math.max(rect.width * .27, x - 32)} L ${x} ${y}`;
    if (exploded && activeCopy) {
      const box = activeCopy.getBoundingClientRect();
      const startX = box.left - rect.left + 5;
      const startY = box.bottom - rect.top + 10;
      const kneeY = Math.max(startY + 9, Math.min(startY + 26, y - 22));
      leader = `M ${startX} ${startY} V ${kneeY} H ${x - 13} L ${x} ${kneeY + 13} V ${y}`;
    }
    svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    svg.querySelector('path')?.setAttribute('d', leader);
    svg.querySelector('circle')?.setAttribute('cx', String(x));
    svg.querySelector('circle')?.setAttribute('cy', String(y));
    svg.setAttribute('data-visible', 'true');
  }, []);

  useLayoutEffect(updateCallout, [beatIndex, updateCallout]);

  useLayoutEffect(() => {
    if (mode === 'live' && copy.current && captionDirection.current && !reducedMotion().matches) {
      assembleCaption(copy.current, captionDirection.current);
    }
  }, [beatIndex, mode]);

  useEffect(() => {
    pausedRef.current = paused;
    if (paused) pointer.current = { x: 0, y: 0 };
    schedule.current();
  }, [paused]);

  useEffect(() => {
    if (mode !== 'loading' && mode !== 'live') return;
    const controller = new AbortController();
    const root = section.current!;
    const pin = stage.current!;
    const renderHost = host.current!;
    let view: Scene | undefined;
    let frame = 0;
    const showCoast = coastFrames(coastFilm.current!, controller.signal);
    showCoast(0);
    let lastChapter = -1;
    let lastBeat = 0;
    let lastProgress: number | undefined;
    let near = true;
    let pointerX = 0;
    let pointerY = 0;
    let lost = false;

    function fallback() {
      if (controller.signal.aborted || lost) return;
      lost = true;
      if (modeRef.current === 'live' && lastChapter >= 0) setSelected(lastChapter);
      showFrames(root.getBoundingClientRect().top < innerHeight && root.getBoundingClientRect().bottom > 0 && modeRef.current === 'live');
    }

    function queueFrame() {
      if (!frame && view && near && !lost && !document.hidden) frame = requestAnimationFrame(draw);
    }

    function draw() {
      frame = 0;
      if (!view || modeRef.current !== 'live' || !near) return;
      const top = parseFloat(getComputedStyle(pin).top);
      const distance = Math.max(1, root.offsetHeight - pin.offsetHeight);
      const progress = Math.round(clamp((top - root.getBoundingClientRect().top) / distance) * 10000) / 10000;
      const chapter = steppedIndex(chapters, progress);
      const beat = steppedIndex(beats, progress);
      if (lastChapter !== chapter) { lastChapter = chapter; setSelected(chapter); }
      if (lastBeat !== beat) {
        captionDirection.current = beat > lastBeat ? 1 : -1;
        const previous = copy.current;
        const exit = captionExit.current;
        if (previous && exit && Number(previous.dataset.beat) === lastBeat && !reducedMotion().matches) {
          scatterCaption(previous, exit, captionDirection.current);
        }
        lastBeat = beat;
        setBeat(beat);
      }
      if (lastProgress !== undefined && soundRef.current && audio.current?.state === 'running' && !pausedRef.current) {
        const crossing = accents.findLastIndex(mark => progress >= mark && lastProgress! < mark);
        if (crossing >= 0) playAccent(audio.current, crossing);
      }
      lastProgress = progress;
      const reactToPointer = progress >= .13 && progress < budsExplodeEnd && !pausedRef.current;
      const x = reactToPointer ? pointer.current.x : 0;
      const y = reactToPointer ? pointer.current.y : 0;
      pointerX += (x - pointerX) * .16;
      pointerY += (y - pointerY) * .16;
      try {
        const caption = beats[beat];
        const beach = progress < coastEnd;
        pin.toggleAttribute('data-coast-frames', beach);
        if (beach) pin.removeAttribute('data-awaiting-model');
        showCoast(progress);
        const exploded = progress >= budsExplodeStart && progress < budsExplodeEnd;
        const budsStudio = progress >= coastEnd && progress < handoffStart;
        const phoneStudio = progress >= handoffStart && progress < phoneLightFadeEnd;
        const lightControls = phoneStudio && progress < .63;
        pin.toggleAttribute('data-buds-exploded', exploded);
        pin.toggleAttribute('data-buds-studio', budsStudio);
        pin.toggleAttribute('data-phone-studio', phoneStudio);
        pin.toggleAttribute('data-light', budsStudio || lightControls || progress >= collectionReveal);
        pin.toggleAttribute('data-glyph-macro', progress >= .722 && progress < .76);
        const watchCut = Math.min(clamp((progress - .901) / (watchReveal - .901)), clamp((.924 - progress) / (.924 - watchReveal)));
        pin.style.setProperty('--watch-cut', String(watchCut * watchCut * (3 - 2 * watchCut)));
        if (phoneStudio) {
          pin.style.setProperty('--studio-entry', String(clamp((progress - handoffStart) / (phoneLightFull - handoffStart))));
          pin.style.setProperty('--studio-fade', String(clamp((progress - phoneLightFadeStart) / (phoneLightFadeEnd - phoneLightFadeStart))));
        }

        const { marker, drawing, drawingOpacity } = view.render(
          progress, pointerX, pointerY, 'anchor' in caption ? caption.anchor : undefined,
        ) ?? {};
        const rect = renderHost.getBoundingClientRect();
        const viewBox = `0 0 ${rect.width} ${rect.height}`;
        if (companion.current) {
          companion.current.style.opacity = String(drawingOpacity ?? 0);
          if (drawing) {
            companion.current.setAttribute('viewBox', viewBox);
            companion.current.querySelectorAll('path').forEach((path, i) => path.setAttribute('d', drawing[i]));
          }
        }

        calloutFrame.current = { rect, marker, beat, exploded };
        updateCallout();
        pin.style.setProperty('--tour-progress', String(progress));
        pin.style.setProperty('--coast-wash', String(clamp((progress - .09) / (coastEnd - .09))));
        pin.querySelector('[data-percent]')!.textContent = `${String(Math.round(progress * 100)).padStart(2, '0')}%`;
      } catch {
        fallback();
      }
      if (Math.abs(x - pointerX) + Math.abs(y - pointerY) > .002) queueFrame();
    }

    function resize() {
      if (renderHost.clientWidth > 0 && renderHost.clientHeight > 0) view?.resize(renderHost.clientWidth, renderHost.clientHeight);
      queueFrame();
    }

    const observer = new ResizeObserver(resize);
    observer.observe(renderHost);
    const visibility = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      if (near) queueFrame();
    }, { rootMargin: '100px' });
    visibility.observe(root);
    schedule.current = queueFrame;
    window.addEventListener('scroll', queueFrame, { passive: true });
    function updateTabVisibility() {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else {
        queueFrame();
      }
    }
    document.addEventListener('visibilitychange', updateTabVisibility);

    async function load() {
      try {
        const engine = await import(new URL('./showcase.js', document.baseURI).href) as Engine;
        if (controller.signal.aborted) return;
        const created = await engine.createScene(renderHost, controller.signal, (value, label) => setLoading({ value, label }), queueFrame, fallback);
        if (controller.signal.aborted) { created.dispose(); return; }
        view = created;
        view.canvas.addEventListener('webglcontextlost', fallback, { once: true });
        resize();
        await view.prepare();
        if (controller.signal.aborted || lost) return;
        setLoading({ value: 100, label: 'Обзор готов' });
        updateMode('live');
        queueFrame();
      } catch {
        fallback();
      }
    }

    void load();
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      observer.disconnect();
      visibility.disconnect();
      window.removeEventListener('scroll', queueFrame);
      document.removeEventListener('visibilitychange', updateTabVisibility);
      view?.canvas.removeEventListener('webglcontextlost', fallback);
      view?.dispose();
      const soundContext = audio.current;
      if (soundContext?.state === 'running') void soundContext.suspend().catch(() => {});
      soundRef.current = false;
      setSound(false);
      schedule.current = () => {};
      calloutFrame.current = undefined;
    };
  // A loading session stays mounted when it becomes live.
  }, [mode === 'loading' || mode === 'live']);

  useEffect(() => () => { if (audio.current) void audio.current.close(); }, []);

  async function toggleSound() {
    try {
      if (!audio.current) audio.current = new AudioContext();
      if (!soundRef.current) await audio.current.resume();
      if (modeRef.current !== 'live') {
        await audio.current.suspend();
        return;
      }
      soundRef.current = !soundRef.current;
      setSound(soundRef.current);
    } catch {
      soundRef.current = false;
      setSound(false);
    }
  }

  function seek(index: number) {
    if (modeRef.current !== 'live') {
      setSelected(index);
      if (modeRef.current === 'intro') showFrames(true);
      return;
    }
    goToTour(false, index);
  }

  const beat = beats[mode === 'live' ? beatIndex : 0];
  const loadingPanel = <>
    <h2 id={modalLoading ? 'loading-title' : undefined}>Подготовка 3D-обзора</h2>
    <p>{loading.label}</p>
    <progress max="100" value={loading.value} aria-label="Загрузка 3D-обзора" />
    <span className="loading-value">{loading.value}%</span>
    <button type="button" className="outline-action" onClick={() => showFrames(true)}>Продолжить без 3D <span aria-hidden="true">→</span></button>
  </>;

  return <section ref={section} id="showcase" className={`tour tour-${mode}`} aria-label="3D-обзор CMF">
    {mode !== 'frames' && <div ref={stage} className="tour-stage" tabIndex={-1} aria-label="Интерактивный обзор"
      onPointerMove={event => {
        if (event.pointerType !== 'mouse' || pausedRef.current) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        pointer.current = { x: 2 * (event.clientX - bounds.left) / bounds.width - 1, y: 2 * (event.clientY - bounds.top) / bounds.height - 1 };
        schedule.current();
      }}
      onPointerLeave={() => { pointer.current = { x: 0, y: 0 }; schedule.current(); }}>
      <div className="tour-render" ref={host} aria-hidden="true" />
      {(mode === 'loading' || mode === 'live') && <img
        ref={coastFilm} className="tour-coast-film" alt="" aria-hidden="true"
        src={coastPoster}
      />}
      <picture className="tour-poster">
        <source media="(max-width: 620px)" srcSet={artwork(selected, true)} />
        <img src={artwork(selected)} alt="" width="1280" height="720" fetchPriority="low" />
      </picture>
      {mode === 'live' && <>
        <svg ref={companion} aria-hidden="true" className="tour-bud-drawing" focusable="false">
          <g className="tour-bud-outline"><path /><path /><path /></g>
          <g className="tour-bud-internals"><path /><path /><path /></g>
        </svg>
        <svg ref={callout} aria-hidden="true" className="tour-callout" data-visible="false">
          <path fill="none" stroke="currentColor" strokeWidth="1" /><circle r="3" fill="currentColor" />
        </svg>
      </>}
      <div className="tour-shade" />
      {mode === 'live' && <div className="tour-watch-cut" aria-hidden="true" />}
      {mode === 'live' && <div ref={captionExit} className="tour-caption-exit" aria-hidden="true" inert />}
      {beat.title && <div key={beatIndex} ref={copy} data-beat={beatIndex} className={`tour-copy${mode === 'live' && beatIndex > 0 ? ' tour-copy-detail' : ''}${beatIndex === beats.length - 1 ? ' tour-copy-final' : ''}`}>
        {beatIndex === 0 && <p className="eyebrow">3D-обзор</p>}
        <CaptionTitle title={beat.title} />
        {beat.body && <p>{beat.body}</p>}
        {beatIndex === 0 && <span className="scroll-cue"><span aria-hidden="true">↕</span> Прокрутите, чтобы начать</span>}
        {beatIndex === beats.length - 1 && <button type="button" className="action" onClick={onCollection}>Смотреть устройства <span aria-hidden="true">→</span></button>}
      </div>}
      <div className="tour-controls" inert={mode === 'loading'}>
        <div className="tour-progress" aria-hidden="true"><span /></div>
        <div className="tour-control-row">
          <div className="tour-chapters" role="group" aria-label="Перейти к главе">
            {chapters.map((chapter, index) => <button type="button" key={chapter.art} title={chapter.title}
              aria-current={selected === index ? 'step' : undefined} onClick={() => seek(index)}>{chapterNames[index]}</button>)}
          </div>
          <label className="tour-mobile-title"><select aria-label="Перейти к главе" value={selected} onChange={event => seek(Number(event.target.value))}>
            {chapters.map((chapter, i) => <option key={chapter.art} value={i}>{chapter.title}</option>)}
          </select></label>
          <div className="tour-tools">
            {mode === 'live' && <>
              <button type="button" className="tour-sound" aria-pressed={sound}
                onClick={() => void toggleSound()}>{sound ? 'Выключить звук' : 'Включить звук'}</button>
              <button type="button" onClick={() => showFrames(true)}>Кадры</button>
            </>}
            <span className="tour-count"><span data-percent style={{ display: mode === 'live' ? undefined : 'none' }}>00%</span> {selected + 1} / {chapters.length}</span>
          </div>
        </div>
        {mode === 'intro' && <p className="tour-mobile-cue">Прокрутите, чтобы начать <span aria-hidden="true">↓</span></p>}
      </div>
      {mode === 'loading' && !modalLoading && <div className="tour-loading-inline"><div className="loading-panel">{loadingPanel}</div></div>}
    </div>}

    <dialog ref={loadingDialog} className="loading-dialog" aria-labelledby="loading-title"
      onCancel={event => { event.preventDefault(); showFrames(true); }}>
      {mode === 'loading' && modalLoading && <div className="loading-panel">{loadingPanel}</div>}
    </dialog>

    {mode === 'frames' && <div className="frame-review">
      <p className="eyebrow">3D-обзор</p>
      <h2 ref={framesHeading} tabIndex={-1}>Обзор в кадрах</h2>
      <p>Выберите сцену или листайте кадры.</p>
      <div className="frame-review-grid">
        <figure>
          <picture>
            <source media="(max-width: 620px)" srcSet={artwork(selected, true)} />
            <img src={artwork(selected)} alt="" width="1280" height="720" />
          </picture>
          <figcaption aria-live="polite">
            <strong>{chapters[selected].title}</strong>
            <p>{chapters[selected].body}</p>
            {chapters[selected].art === 'drivers' && <dl className="frame-bud-parts">
              {budParts.map(({ anchor, title, body }) => (
                <div key={anchor}><dt>{title}</dt><dd>{body}</dd></div>
              ))}
            </dl>}
          </figcaption>
          <div className="frame-pagination">
            <button className="circle-arrow" aria-label="Предыдущая сцена" disabled={selected === 0} onClick={() => seek(selected - 1)}>←</button>
            <span>{selected + 1} / {chapters.length}</span>
            <button className="circle-arrow" aria-label="Следующая сцена" disabled={selected === chapters.length - 1} onClick={() => seek(selected + 1)}>→</button>
          </div>
        </figure>
        <ol className="frame-list">
          {chapters.map(({ title }, index) => <li key={title}>
            <button aria-current={selected === index ? 'step' : undefined} type="button" onClick={() => seek(index)}>
              <span>{String(index + 1).padStart(2, '0')}</span>{title}
            </button>
          </li>)}
        </ol>
      </div>
      <div className="review-actions">
        <button className="action" type="button" onClick={onCollection}>Смотреть устройства <span aria-hidden="true">→</span></button>
        {canAnimate && <button className="text-action" type="button" onClick={() => {
          explicitEntry.current = true;
          entryChapter.current = selected;
          setModalLoading(true);
          setLoading({ value: 0, label: 'Загрузка модели и света' });
          updateMode('loading');
        }}>Открыть 3D-обзор</button>}
      </div>
    </div>}
  </section>;
}
