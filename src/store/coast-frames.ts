import { coastEnd } from '../showcase/chapters';

const frameCount = 49;
export const coastPortraitQuery = '(max-width: 620px), (max-aspect-ratio: 4/5)';

export function coastFrames(layer: HTMLImageElement, signal: AbortSignal) {
  const media = matchMedia(coastPortraitQuery);
  const loaded = new Map<number, HTMLImageElement>();
  const pending = new Set<number>();
  const failed = new Set<number>();
  let requested = 0;
  let visible = false;
  let portrait = media.matches;
  let generation = 0;

  function show() {
    const exact = loaded.get(requested);
    if (!exact || !visible) return;
    if (layer.src !== exact.src) layer.src = exact.src;
  }

  function load(index: number) {
    const image = new Image();
    const version = generation;
    pending.add(index);
    image.src = `material/cmf/coast-frames/${portrait ? 'portrait' : 'wide'}/${String(index).padStart(3, '0')}.webp`;
    void image.decode().then(() => {
      if (signal.aborted || version !== generation) return;
      loaded.set(index, image);
      show();
    }, () => {
      if (!signal.aborted && version === generation) failed.add(index);
    }).finally(() => {
      if (signal.aborted || version !== generation) return;
      pending.delete(index);
      warm();
    });
  }

  function warm() {
    if (!visible || signal.aborted) return;
    // Keep requests near the playhead. A fast seek gets priority over speculative frames.
    for (const offset of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      if (pending.size >= 4) break;
      const index = requested + offset;
      if (index >= 0 && index < frameCount && !loaded.has(index) && !pending.has(index) && !failed.has(index)) {
        load(index);
      }
    }
  }

  return (progress: number) => {
    visible = progress < coastEnd;
    if (!visible) return;
    if (portrait !== media.matches) {
      portrait = media.matches;
      generation++;
      loaded.clear();
      pending.clear();
      failed.clear();
      layer.src = portrait ? 'material/cmf/frame-coast-mobile.webp' : 'material/cmf/coast.webp';
    }
    requested = Math.min(frameCount - 1, Math.round((progress / coastEnd) * (frameCount - 1)));
    for (const index of loaded.keys()) {
      if (Math.abs(index - requested) > 8) loaded.delete(index);
    }
    show();
    warm();
  };
}
