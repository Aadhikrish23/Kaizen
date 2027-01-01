import React, { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

const SIZES = [500, 750, 1000, 2000];
const size = (ml: number) => (ml < 1000 ? `${ml} ml` : `${ml / 1000} L`);

interface Props {
  bottle: { sizeMl: number; leftMl: number } | null;
  onDrink: (amount: number, leftMl: number) => void;
  /** Refill, a new size or a correction: nothing was drunk */
  onSet: (sizeMl: number, leftMl: number) => void;
}

/** Slide to what is left in the bottle; the difference is what was drunk. */
export const BottleCard: React.FC<Props> = ({ bottle, onDrink, onSet }) => {
  const [left, setLeft] = useState(bottle?.leftMl ?? 0);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => setLeft(bottle?.leftMl ?? 0), [bottle?.leftMl, bottle?.sizeMl]);

  if (!bottle || choosing) {
    return (
      <Card title="How big is your bottle?">
        <div className="flex flex-wrap gap-2">
          {SIZES.map((ml) => (
            <Button key={ml} variant="secondary" onClick={() => { onSet(ml, ml); setChoosing(false); }}>{size(ml)}</Button>
          ))}
        </div>
      </Card>
    );
  }

  const drunk = bottle.leftMl - left;
  const fill = (left / bottle.sizeMl) * 150;
  return (
    <Card
      title="My bottle"
      action={<button type="button" onClick={() => setChoosing(true)} className="text-xs text-kaizen-muted underline underline-offset-4 py-1">{size(bottle.sizeMl)}, change</button>}
    >
      <div className="flex items-center gap-5">
        <svg viewBox="0 0 80 190" className="w-20 shrink-0" aria-hidden="true">
          <clipPath id="bottle-shape"><path d="M28 14h24v18c0 8 18 12 18 30v116q0 8-8 8H18q-8 0-8-8V62c0-18 18-22 18-30z" /></clipPath>
          <rect clipPath="url(#bottle-shape)" x="0" y={186 - fill} width="80" height={fill} className="fill-cyan-400/70" />
          <path d="M28 14h24v18c0 8 18 12 18 30v116q0 8-8 8H18q-8 0-8-8V62c0-18 18-22 18-30z" fill="none" strokeWidth="3" className="stroke-cyan-400" />
          <rect x="26" y="2" width="28" height="11" rx="3" className="fill-cyan-400" />
        </svg>
        <div className="min-w-0 flex-1 space-y-3">
          <p className="text-2xl font-mono font-bold text-white">{left} ml <span className="text-sm font-normal text-kaizen-muted">left</span></p>
          <input
            type="range"
            min={0}
            max={bottle.sizeMl}
            step={50}
            value={left}
            onChange={(e) => setLeft(Number(e.target.value))}
            aria-label="Water left in the bottle, ml"
            className="w-full accent-cyan-400"
          />
          <div className="flex flex-wrap gap-2">
            {drunk > 0 && <Button variant="primary" onClick={() => onDrink(drunk, left)}>I drank {drunk} ml</Button>}
            {drunk < 0 && <Button variant="primary" onClick={() => onSet(bottle.sizeMl, left)}>Correct to {left} ml</Button>}
            <Button variant="secondary" onClick={() => onSet(bottle.sizeMl, bottle.sizeMl)}>Refill</Button>
          </div>
          {drunk === 0 && <p className="text-xs text-kaizen-muted">After a drink, slide to what is left.</p>}
        </div>
      </div>
    </Card>
  );
};
