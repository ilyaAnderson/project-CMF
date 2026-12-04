import { Fragment } from 'react';

type Direction = 1 | -1;

export function CaptionTitle({ title }: { title: string }) {
  return <h2 aria-label={title}>
    {title.split(/(\s+)/u).map((word, index) => /^\s*$/u.test(word)
      ? <Fragment key={index}>{word}</Fragment>
      : <span className="tour-caption-word" key={index} aria-hidden="true">
        {Array.from(word, (letter, i) => <span className="tour-caption-letter" key={i}>{letter}</span>)}
      </span>)}
  </h2>;
}

function captionPieces(caption: HTMLElement) {
  return [
    ...caption.querySelectorAll<HTMLElement>('.tour-caption-letter'),
    ...caption.querySelectorAll<HTMLElement>(':scope > :not(h2)'),
  ];
}

function dispersedPosition(index: number, direction: Direction) {
  const x = direction * (6 + index * 7 % 13);
  const y = index * 13 % 25 - 12;
  const angle = direction * (index * 7 % 19 - 9);
  return `translate(${x}px, ${y}px) rotate(${angle}deg)`;
}

export function assembleCaption(caption: HTMLElement, direction: Direction) {
  captionPieces(caption).forEach((piece, index) => {
    const letter = piece.classList.contains('tour-caption-letter');
    piece.animate([
      { opacity: 0, transform: letter ? dispersedPosition(index, direction) : 'translateY(7px)' },
      { opacity: 1, transform: 'none' },
    ], {
      delay: letter ? 120 + Math.min(index * 4, 65) : 170,
      duration: letter ? 220 : 180,
      easing: 'cubic-bezier(.18,.65,.3,1)',
      fill: 'backwards',
    });
  });
}

export function scatterCaption(caption: HTMLElement, layer: HTMLElement, direction: Direction) {
  // Keep the old caption in place even when the new scene changes its layout or colors.
  const box = caption.getBoundingClientRect();
  const bounds = layer.getBoundingClientRect();
  const outgoing = caption.cloneNode(true) as HTMLElement;
  outgoing.removeAttribute('data-beat');
  Object.assign(outgoing.style, {
    left: `${box.left - bounds.left}px`,
    top: `${box.top - bounds.top}px`,
    bottom: 'auto',
    width: `${box.width}px`,
    maxWidth: 'none',
    color: getComputedStyle(caption).color,
  });

  const original = captionPieces(caption);
  const pieces = captionPieces(outgoing);
  const states = original.map(piece => {
    const style = getComputedStyle(piece);
    return { opacity: Number(style.opacity), transform: style.transform, color: style.color, maxWidth: style.maxWidth };
  });

  if (!states.some(state => state.opacity > 0)) return;
  layer.replaceChildren(outgoing);

  const animations = pieces.map((piece, index) => {
    const { opacity, transform, color, maxWidth } = states[index];
    const letter = piece.classList.contains('tour-caption-letter');
    Object.assign(piece.style, { color, maxWidth });
    return piece.animate([
      { opacity, transform },
      { opacity: 0, transform: letter ? dispersedPosition(index, direction === 1 ? -1 : 1) : 'translateY(-5px)' },
    ], {
      delay: letter ? (index * 11 % 7) * 7 : 0,
      duration: letter ? 149 : 112,
      easing: 'cubic-bezier(.33,0,.7,1)',
      fill: 'both',
    });
  });
  void Promise.allSettled(animations.map(animation => animation.finished)).then(() => outgoing.remove());
}
