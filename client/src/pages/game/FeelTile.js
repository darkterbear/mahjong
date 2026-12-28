import { useEffect, useRef, useState } from 'react';
import { tileImageUrl } from '../../sharedTiles';
import { HEIGHT, WIDTH, loadEdges, makeInk } from './feelInk';

export function FeelTile({ tile, reveal }) {
  const face = useRef(null);
  const ink = useRef(null);
  const previous = useRef(null);
  const [inverted] = useState(() => Math.random() < 0.5);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const field = makeInk(face.current, inverted);
    ink.current = field;
    loadEdges(tileImageUrl(tile)).then(field.arrange).catch(() => {
      if (ink.current === field) setFailed(true);
    });
    let frame;
    function tick(now) {
      field.draw(now);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      ink.current = null;
    };
  }, [tile, inverted]);

  function brush(e) {
    const canvas = e.currentTarget;
    if (e.type === 'pointerdown') {
      if (!e.isPrimary || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
    }
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    const rect = canvas.getBoundingClientRect();
    const point = {
      x: (e.clientX - rect.left) * WIDTH / rect.width,
      y: (e.clientY - rect.top) * HEIGHT / rect.height,
    };
    ink.current?.stroke(previous.current || point, point);
    previous.current = point;
  }

  return (
    <div className="feel-tile">
      <canvas ref={face} width={WIDTH * 2} height={HEIGHT * 2} tabIndex={0} role="button"
        aria-label="Feel drawn tile. Drag and release or press Enter to reveal."
        onPointerDown={brush} onPointerMove={brush}
        onLostPointerCapture={reveal}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') reveal(); }} />
      <span>{failed ? 'Tap to reveal' : 'Drag to feel · Release to reveal'}</span>
    </div>
  );
}
