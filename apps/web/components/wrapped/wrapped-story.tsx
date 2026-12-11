import { brandColors, Logo } from '@repo/ui';
import { X } from '@repo/ui/icons';
import { Link } from '@tanstack/react-router';
import { useTranslations } from 'use-intl';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

/** Quanto deve muoversi la rotella per cambiare schermata, e per quanto si ferma. */
const WHEEL_THRESHOLD = 60;
const WHEEL_LOCK_MS = 700;
const SWIPE_MIN = 50;

export type WrappedSlide = {
  id: string;
  render: (controls: { restart: () => void }) => ReactNode;
};

/**
 * La sequenza del Wrapped a tutta finestra: una schermata alla volta, avanti
 * con rotella, frecce, clic a destra e swipe. L'ultima è il riepilogo, che
 * scorre come una pagina se è più alta della finestra.
 *
 * Un gesto della rotella vale una schermata: un trackpad manda decine di
 * eventi per gesto, e senza la soglia e la pausa una passata ne salterebbe
 * tre.
 */
export function WrappedStory({
  slides,
  atEnd = false,
  onAtEndChange,
}: {
  slides: WrappedSlide[];
  /**
   * Se si parte dal riepilogo. Sta nell'URL di chi monta la storia: chi apre
   * un gioco dal riepilogo e torna indietro deve ritrovarlo, non l'intro.
   */
  atEnd?: boolean;
  onAtEndChange?: (atEnd: boolean) => void;
}) {
  const t = useTranslations('wrapped');
  const last = slides.length - 1;
  const [index, setIndex] = useState(() => (atEnd ? last : 0));
  const stage = useRef<HTMLDivElement>(null);
  const wheel = useRef({ total: 0, lockedUntil: 0 });
  const touch = useRef<{ x: number; y: number } | null>(null);

  const go = useCallback(
    (delta: number) =>
      setIndex((current) => Math.max(0, Math.min(last, current + delta))),
    [last],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, [role=dialog]')
      )
        return;
      if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(event.key)) {
        event.preventDefault();
        go(1);
      } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(event.key)) {
        event.preventDefault();
        go(-1);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    function onWheel(event: WheelEvent) {
      const scroller = element!.querySelector<HTMLElement>('[data-scroll]');
      if (scroller && scroller.scrollHeight > scroller.clientHeight) {
        const atTop = scroller.scrollTop <= 0;
        // Il riepilogo scorre da sé; solo in cima la rotella torna indietro.
        if (!(atTop && event.deltaY < 0)) return;
      }
      event.preventDefault();
      const now = performance.now();
      const state = wheel.current;
      if (now < state.lockedUntil) return;
      state.total += event.deltaY + event.deltaX;
      if (Math.abs(state.total) < WHEEL_THRESHOLD) return;
      go(state.total > 0 ? 1 : -1);
      state.total = 0;
      state.lockedUntil = now + WHEEL_LOCK_MS;
    }
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [go]);

  // La pausa riparte da zero a ogni schermata nuova.
  useEffect(() => {
    wheel.current.total = 0;
  }, [index]);

  useEffect(() => {
    if ((index === last) !== atEnd) onAtEndChange?.(index === last);
  }, [index, last, atEnd, onAtEndChange]);

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col overflow-hidden text-white select-none"
      style={{ background: brandColors.navy }}
    >
      <header className="relative z-10 flex flex-col gap-3 px-4 pt-3 md:px-8">
        <nav className="flex gap-1.5" aria-label={t('progress')}>
          {slides.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={t('goTo', { n: i + 1, total: slides.length })}
              aria-current={i === index ? 'step' : undefined}
              className="group -my-2 flex-1 cursor-pointer py-2"
            >
              <span className="block h-1 overflow-hidden rounded-full bg-white/20 transition-[height] group-hover:h-1.5">
                <span
                  className="block h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: i <= index ? '100%' : '0%',
                    background: brandColors.aqua,
                  }}
                />
              </span>
            </button>
          ))}
        </nav>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold tracking-wide text-white/80">
            <Logo size={28} />
            PileCue
          </div>
          <div className="flex items-center gap-2">
            {index < last && (
              <button
                type="button"
                onClick={() => setIndex(last)}
                className="rounded-full px-3 py-1.5 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
              >
                {t('skip')}
              </button>
            )}
            <Link
              to="/"
              aria-label={t('close')}
              className="rounded-full p-2 text-white/80 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-white"
            >
              <X size={20} color={brandColors.white} />
            </Link>
          </div>
        </div>
      </header>

      <div
        ref={stage}
        className="relative flex-1 overflow-hidden"
        onClick={(event) => {
          if (index === last) return;
          if ((event.target as HTMLElement).closest('a, button')) return;
          const box = event.currentTarget.getBoundingClientRect();
          go(event.clientX - box.left < box.width * 0.3 ? -1 : 1);
        }}
        onTouchStart={(event) => {
          const point = event.touches[0]!;
          touch.current = { x: point.clientX, y: point.clientY };
        }}
        onTouchEnd={(event) => {
          const start = touch.current;
          touch.current = null;
          if (!start) return;
          const point = event.changedTouches[0]!;
          const dx = point.clientX - start.x;
          const dy = point.clientY - start.y;
          const along = Math.abs(dx) > Math.abs(dy) ? dx : dy;
          if (Math.abs(along) < SWIPE_MIN) return;
          if (index === last && along > 0 && Math.abs(dy) > Math.abs(dx))
            return;
          go(along < 0 ? 1 : -1);
        }}
      >
        <div
          key={slides[index]!.id}
          aria-live="polite"
          className="absolute inset-0 motion-safe:animate-[wrapped-in_450ms_ease-out_both]"
        >
          {slides[index]!.render({ restart: () => setIndex(0) })}
        </div>
      </div>
    </div>
  );
}
