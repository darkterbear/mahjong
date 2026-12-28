import { useLayoutEffect, useRef, useState } from 'react';
import { tileImageUrl } from '../../sharedTiles';

export function FeelTile({ tile, reveal }) {
  const cover = useRef(null);
  const [inverted] = useState(() => Math.random() < 0.5);
  useLayoutEffect(() => {
    const ctx = cover.current.getContext('2d');
    ctx.fillStyle = '#fffbed';
    ctx.fillRect(0, 0, 240, 320);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = 48;
    ctx.lineCap = 'round';
  }, []);

  function brush(e) {
    const canvas = e.currentTarget;
    const ctx = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * canvas.width / rect.width;
    const y = (e.clientY - rect.top) * canvas.height / rect.height;
    if (e.type === 'pointerdown') {
      if (!e.isPrimary || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      ctx.beginPath();
      ctx.moveTo(x, y);
    }
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  return (
    <div className="feel-tile">
      <img alt="" src={tileImageUrl(tile)} draggable={false}
        style={{ transform: inverted ? 'rotate(180deg)' : 'none' }} />
      <canvas ref={cover} width="240" height="320" tabIndex={0} role="button"
        aria-label="Feel drawn tile. Drag and release or press Enter to reveal."
        onPointerDown={brush} onPointerMove={brush}
        onLostPointerCapture={reveal}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') reveal(); }} />
      Drag to feel · Release to reveal
    </div>
  );
}
