import { brandColors } from '@repo/ui';

import { igdbCoverUrl } from '@/lib/igdb-image';

/** Una custodia: copertina 264×374 come quelle di IGDB, spessa come un DVD. */
const WIDTH = 150;
const HEIGHT = Math.round((WIDTH * 374) / 264);
const THICKNESS = 18;

/** Spostamenti e rotazioni fissi, per una pila un po' storta ma sempre uguale. */
const JITTER = [
  [0, 0, 0],
  [-10, 6, -5],
  [8, -4, 4],
  [-6, -8, -3],
  [10, 6, 6],
  [-4, 4, -2],
] as const;

/**
 * Una pila di custodie di videogiochi vista dall'alto, con le copertine dei
 * giochi più giocati: il primo in cima. È 3D vero (CSS): lo spessore sono
 * strati sovrapposti della stessa sagoma arrotondata, così gli angoli restano
 * tondi anche di lato. Le custodie cadono una alla volta (`wrapped-fall` in
 * `globals.css`), salvo col movimento ridotto.
 */
export function CasePile({ covers }: { covers: string[] }) {
  const pile = covers.slice(0, JITTER.length).reverse();
  if (pile.length === 0) return null;
  return (
    <div
      aria-hidden
      className="relative shrink-0"
      style={{ width: 300, height: 300 }}
    >
      <div
        className="absolute"
        style={{
          left: (300 - WIDTH) / 2,
          top: 180 - HEIGHT / 2,
          width: WIDTH,
          height: HEIGHT,
          transformStyle: 'preserve-3d',
          transform: 'rotateX(58deg) rotateZ(-38deg)',
        }}
      >
        {pile.map((cover, index) => {
          const [x, y, turn] = JITTER[pile.length - 1 - index]!;
          const top = index === pile.length - 1;
          return (
            <div
              key={index}
              className="absolute inset-0 motion-safe:animate-[wrapped-fall_550ms_cubic-bezier(.2,.9,.3,1.1)_both]"
              style={{
                transformStyle: 'preserve-3d',
                transform: `translate3d(${x}px, ${y}px, ${index * (THICKNESS + 3)}px) rotateZ(${turn}deg)`,
                animationDelay: `${150 + index * 110}ms`,
              }}
            >
              {Array.from({ length: THICKNESS }, (_, layer) => (
                <div
                  key={layer}
                  className="absolute inset-0 rounded-[10px]"
                  style={{
                    transform: `translateZ(${layer}px)`,
                    background:
                      layer < THICKNESS - 2
                        ? top
                          ? brandColors.aquaSide
                          : brandColors.violetSide
                        : top
                          ? brandColors.aquaEdge
                          : brandColors.violetEdge,
                  }}
                />
              ))}
              <div
                className="absolute inset-0 rounded-[10px] p-1.5"
                style={{
                  transform: `translateZ(${THICKNESS}px)`,
                  background: top ? brandColors.aqua : brandColors.violet,
                }}
              >
                <img
                  src={igdbCoverUrl(cover, 'cover_big', false)}
                  alt=""
                  className="h-full w-full rounded-[6px] object-cover"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
