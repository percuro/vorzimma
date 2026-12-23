import type { CSSProperties } from 'react';
import { useFormat } from '../../hooks/useFormat';
import { Badge } from '../../components/Badge';
import { clockOf } from '../../lib/dates';
import { ARC, below, type Mark } from './arcMarks';

const at = (share: number) => ({ '--x': `${(share * 100).toFixed(2)}%`, '--y': `${(below(share) * 100).toFixed(2)}%` }) as CSSProperties;

/**
 * The way of the sun over the landscape, with what the day brings along it. Decoration: the words
 * inside it and the day below say the same. `sun`: where it stands; null: it is night, the moon hangs
 * beside the way; undefined: another day, which has neither. `gone`: how much of the way is behind,
 * `light`: how much of the day is done, the sun shines by it.
 */
export function Arc({ marks, sun, gone, light = 0 }: { marks: Mark[]; sun?: number | null; gone: number; light?: number }) {
  const f = useFormat();
  return (
    <div className="arc" style={{ '--k': light } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <linearGradient id="way" x1="0" x2="1" y1="0" y2="0"><stop offset={gone} className="gone" /><stop offset={gone} className="ahead" /></linearGradient>
        {/* The parabola of below() */}
        <path d="M0 100Q50 -100 100 100" vectorEffect="non-scaling-stroke" />
      </svg>
      {typeof sun === 'number' && <i className="sun" style={at(sun)} />}
      {sun === null && <i className="moon" />}
      {marks.map((mark) => {
        // Right beside the sun a sign would cover it
        const sign = mark.next && !(typeof sun === 'number' && mark.share - sun < 0.1);
        return <span key={mark.key} className={sign ? 'at next' : mark.over ? 'at over' : 'at'} style={at(mark.share)}>{sign && <Badge topic={mark.entry.topic} />}</span>;
      })}
      <p><span>{f.clock(clockOf(ARC.from))}</span><span>{f.clock(clockOf(ARC.to))}</span></p>
    </div>
  );
}
