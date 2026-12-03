import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Tour, media, type TourHandle } from './tour';

function ProductTour() {
  const tour = useRef<TourHandle>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const dialogs = [...document.querySelectorAll<HTMLDialogElement>('.site-dialog')];
    const observer = new MutationObserver(() => setPaused(dialogs.some((dialog) => dialog.open)));
    dialogs.forEach((dialog) => observer.observe(dialog, { attributes: true, attributeFilter: ['open'] }));
    const link = document.querySelector<HTMLAnchorElement>('.tour-nav a[href="#showcase"]');
    const begin = (event: MouseEvent) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      tour.current?.begin();
    };
    const openFromHash = () => {
      if (location.hash === '#showcase') tour.current?.begin();
    };
    link?.addEventListener('click', begin);
    window.addEventListener('hashchange', openFromHash);
    openFromHash();
    return () => {
      observer.disconnect();
      link?.removeEventListener('click', begin);
      window.removeEventListener('hashchange', openFromHash);
    };
  }, []);
  return (
    <>
      <section className="hero" aria-labelledby="tour-intro-title">
        <picture className="hero-image">
          <source media="(max-width:620px)" srcSet={media('hero-mobile')} />
          <img src={media('hero')} alt="" loading="lazy" width="1440" height="960" />
        </picture>
        <div className="hero-inner">
          <p className="eyebrow">CMF by Nothing</p>
          <h1 id="tour-intro-title">Buds Pro 2</h1>
          <p className="hero-subtitle">Два динамика. Один Smart Dial.</p>
          <div className="hero-actions">
            <button type="button" className="action" onClick={() => tour.current?.begin()}>
              Начать 3D-обзор
            </button>
            <a className="text-action" href="#product-collections">
              К коллекции
            </a>
          </div>
        </div>
        <div className="hero-specs">
          <span>11 мм + 6 мм</span>
          <span>Оранжевый</span>
        </div>
      </section>
      <Tour
        ref={tour}
        paused={paused}
        onCollection={() => {
          document.querySelector<HTMLElement>('#product-collections')?.focus({ preventScroll: true });
          document.getElementById('product-collections')?.scrollIntoView({ behavior: 'instant' });
        }}
      />
    </>
  );
}
createRoot(document.getElementById('tour-root')!).render(<ProductTour />);
