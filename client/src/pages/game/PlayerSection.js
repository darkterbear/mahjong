import { useRef, useState } from 'react';
import { tileImageUrl, hiddenTileUrl, tileLabel } from '../../sharedTiles';
import { discard } from '../../api';
import './PlayerSection.scss';

function tileImg(tileId, key, extraClass = '') {
  return (
    <img
      key={key}
      className={`tile ${extraClass}`}
      src={tileImageUrl(tileId)}
      alt=""
    />
  );
}

export function PlayerSection({ state, viewer, other }) {
  if (viewer === 'self') return <SelfSection key={state.available_actions.includes('discard') ? 'turn' : 'waiting'} state={state} />;
  return <OtherSection state={state} other={other} />;
}

function SelfSection({ state }) {
  const { hand, melds, flowers } = state.you;
  const canDiscard = state.available_actions.includes('discard');
  const isYourTurn = state.current_turn_seat === state.you.seat;

  const zone = useRef(null);
  const [drag, setDrag] = useState(null);

  function start(e, index) {
    if (!e.isPrimary || e.button !== 0 || drag) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ index, id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 });
  }

  function overZone(e) {
    const r = zone.current.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX < r.right &&
      e.clientY >= r.top && e.clientY < r.bottom;
  }

  function move(e) {
    if (drag?.id !== e.pointerId) return;
    setDrag({ ...drag, dx: e.clientX - drag.x, dy: e.clientY - drag.y, active: overZone(e) });
  }

  function finish(e) {
    if (drag?.id !== e.pointerId) return;
    setDrag(null);
    if (e.type === 'pointerup' && canDiscard && e.clientY < drag.y && overZone(e)) {
      discard(hand[drag.index]);
    }
  }

  return (
    <div className={`player-section self ${drag ? 'dragging' : ''}`}>
      {drag && <div ref={zone} className={`drop-zone discard hand-discard ${drag.active ? 'active' : ''}`}>
        <span aria-hidden="true">↑</span> Discard
      </div>}
      <div className={`meta-row ${isYourTurn ? 'active-turn' : ''}`}>
        <span className="username">{state.you.username || 'You'}</span>
      </div>
      <div className="hand-row">
        {hand.map((t, i) => {
          const blocked = t === state.you.forbidden_discard;
          if (!canDiscard || blocked) return tileImg(t, `h${i}`, blocked ? 'blocked' : '');
          const held = drag?.index === i;
          return <img key={`h${i}`} className={`tile playable ${held ? 'held' : ''}`}
            src={tileImageUrl(t)} alt={tileLabel(t)} draggable={false}
            title="Drag up to discard"
            style={held ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
            onPointerDown={e => start(e, i)} onPointerMove={move}
            onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />;
        })}
        {flowers.length > 0 && (
          <span className="flower-row">
            {flowers.map((f, i) => tileImg(f, `fl${i}`))}
          </span>
        )}
        <span className="meld-row">
          {melds.map((m, i) => (
            <span key={i} className="meld">
              {orderMeldTiles(m).map((t, j) => tileImg(t, `${i}-${j}`))}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

function OtherSection({ state, other }) {
  const offset = (other.seat - state.you.seat + 4) % 4;
  const side = ['', 'right', 'top', 'left'][offset];
  const pending = other.pending_flowers || [];
  const isTheirTurn = state.current_turn_seat === other.seat;
  // When the server reveals the winner's hand (on settlement), `other.hand`
  // is populated — render the real tiles instead of the hidden backs.
  const revealedHand = other.hand;
  const hiddenCount = revealedHand
    ? 0
    : Math.max(0, other.hand_count - pending.length);
  return (
    <div className={`player-section other ${side}`}>
      <div className={`meta-row ${isTheirTurn ? 'active-turn' : ''}`}>
        <span className="username">{other.username}</span>
      </div>
      <div className={`hand-row ${revealedHand ? '' : 'hidden-hand'}`}>
        {revealedHand
          ? revealedHand.map((t, i) => tileImg(t, `r${i}`))
          : Array.from({ length: hiddenCount }, (_, i) => (
              <img key={`h${i}`} className="tile" src={hiddenTileUrl()} alt="" />
            ))}
        {!revealedHand && pending.map((f, i) => tileImg(f, `pf${i}`))}
        {other.flowers.length > 0 && (
          <span className="flower-row">
            {other.flowers.map((f, i) => tileImg(f, `fl${i}`))}
          </span>
        )}
        <span className="meld-row">
          {other.melds.map((m, i) => (
            <span key={i} className="meld">
              {m.concealed_hidden
                ? m.tiles.map((_, j) => (
                    <img
                      key={`${i}-${j}`}
                      className="tile"
                      src={hiddenTileUrl()}
                      alt=""
                    />
                  ))
                : orderMeldTiles(m).map((t, j) => tileImg(t, `${i}-${j}`))}
            </span>
          ))}
        </span>
      </div>
    </div>
  );
}

// For a chi meld, render the claimed (discarded) tile in the middle so it's
// visually distinct from the two tiles the claimer contributed.
function orderMeldTiles(meld) {
  if (meld.type === 'CHI' && meld.source_tile != null && meld.tiles.length === 3) {
    const claimed = meld.source_tile;
    const own = meld.tiles.filter((t) => t !== claimed);
    if (own.length === 2) {
      own.sort((a, b) => a - b);
      return [own[0], claimed, own[1]];
    }
    // Handles the edge case where the claimed tile id appears in `own` too
    // (would only happen with bad data); fall back to original order.
  }
  return meld.tiles;
}
