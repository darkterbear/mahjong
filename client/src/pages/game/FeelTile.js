import { useEffect, useRef, useState } from 'react';
import { discard } from '../../api';
import { tileImageUrl } from '../../sharedTiles';
import { HEIGHT, WIDTH, loadEdges, makeInk } from './feelInk';

export function FeelTile({ tile, reveal }) {
  const face = useRef(null);
  const discardArea = useRef(null);
  const handArea = useRef(null);
  const [active, setActive] = useState(null);
  const [sending, setSending] = useState(false);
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

  // Pointer capture keeps events on the canvas even over the drop targets.
  function targetAt(e) {
    for (const area of [discardArea, handArea]) {
      const r = area.current.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX < r.right &&
          e.clientY >= r.top && e.clientY < r.bottom) return area;
    }
    return null;
  }

  function reset() {
    previous.current = null;
    setActive(null);
  }

  function choose(area) {
    if (sending) return;
    if (area === discardArea) {
      setSending(true);
      discard(tile);
    } else if (area === handArea) {
      reveal();
    }
  }

  function release(e) {
    if (!previous.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    reset();
    choose(targetAt(e));
  }

  function brush(e) {
    if (sending) return;
    const canvas = e.currentTarget;
    if (e.type === 'pointerdown') {
      if (!e.isPrimary || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
    }
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    setActive(targetAt(e));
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
      <button ref={discardArea} disabled={sending} onClick={() => choose(discardArea)}
        className={`drop-zone discard ${active === discardArea ? 'active' : ''}`}>
        <span aria-hidden="true">↑</span> Discard
      </button>
      <canvas ref={face} width={WIDTH * 2} height={HEIGHT * 2}
        aria-label="Brush the tile, then release above to discard or below to enter into hand."
        onPointerDown={brush} onPointerMove={brush} onPointerUp={release}
        onPointerCancel={reset} onLostPointerCapture={reset} />
      {failed && <small>Tile preview unavailable</small>}
      <button ref={handArea} disabled={sending} onClick={() => choose(handArea)}
        className={`drop-zone hand ${active === handArea ? 'active' : ''}`}>
        <span aria-hidden="true">↓</span> Enter into hand
      </button>
    </div>
  );
}
