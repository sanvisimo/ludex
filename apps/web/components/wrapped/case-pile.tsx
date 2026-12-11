import { caseBox, caseShapes } from '@repo/ui';

const violet = caseShapes('violet');
const aqua = caseShapes('aqua');

/**
 * La pila di custodie del marchio, alta `count`: viola sotto, acqua in cima.
 * Le custodie cadono una alla volta (`wrapped-drop` in `globals.css`), salvo con
 * il movimento ridotto.
 */
export function CasePile({
  count,
  width = 160,
}: {
  count: number;
  width?: number;
}) {
  const height = (width * caseBox.height) / caseBox.width;
  const step = height * 0.42;
  return (
    <div
      aria-hidden
      className="relative"
      style={{ width, height: height + step * (count - 1) }}
    >
      {Array.from({ length: count }, (_, index) => {
        const fromTop = count - 1 - index;
        return (
          <svg
            key={index}
            width={width}
            height={height}
            viewBox={`-2 -2 ${caseBox.width + 4} ${caseBox.height + 4}`}
            overflow="visible"
            className="absolute left-0 motion-safe:animate-[wrapped-drop_500ms_cubic-bezier(.2,.9,.3,1.2)_both]"
            style={{
              top: step * fromTop,
              animationDelay: `${200 + index * 90}ms`,
            }}
          >
            {(index === count - 1 ? aqua : violet).map((shape, i) => (
              <path
                key={i}
                d={shape.d}
                fill={shape.fill}
                stroke={shape.fill}
                strokeWidth={2.5}
                strokeLinejoin="round"
              />
            ))}
          </svg>
        );
      })}
    </div>
  );
}
