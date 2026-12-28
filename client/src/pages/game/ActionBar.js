import { useState } from 'react';
import {
  rollDice, drawFront, drawBack, claim,
  declareConcealedGang, declareAddedGang, declareSelfHu, nextHand,
  claimDecision, claimWait,
} from '../../api';
import { tileImageUrl } from '../../sharedTiles';
import './ActionBar.scss';

function TimedButton({ children, onClick, durationSeconds, className }) {
  const animStyle = durationSeconds > 0
    ? { animationDuration: `${durationSeconds}s` }
    : { display: 'none' };
  return (
    <button className={`timed ${className || ''}`} onClick={onClick}>
      <span className="timer-fill" style={animStyle} />
      <span className="timer-label">{children}</span>
    </button>
  );
}

const LABELS = {
  roll_dice: 'Roll Dice',
  draw_front: 'Draw',
  draw_back: 'Draw (back)',
  hu: 'Hu!',
  peng: 'Peng',
  chi: 'Chi',
  gang_open: 'Kong',
  declare_concealed_gang: 'Concealed Kong',
  declare_added_gang: 'Add Kong',
  next_hand: 'Next Hand',
  pass: 'Pass',
};

export function ActionBar({ state, children }) {
  return <div className="action-bar">{children}<Actions state={state} /></div>;
}

function Actions({ state }) {
  const [picker, setPicker] = useState(null); // 'concealed' | 'added' | 'chi' | null
  const actions = state.available_actions || [];
  // Draws are auto-handled server-side (front draw + kong replacement), so
  // suppress the buttons even when the server briefly advertises them in
  // available_actions between state transitions.
  const buttons = actions.filter(
    (a) => !['discard', 'declare_flower', 'draw_front', 'draw_back'].includes(a)
  );
  const isCurrentSeat = state.current_turn_seat === state.you.seat;
  const showSelfHu = actions.includes('hu') && isCurrentSeat;

  const pcw = state.pending_claim_window;
  const inClaimWindow = pcw != null;
  const youDecided = pcw?.you_decided;
  const youWaiting = pcw?.you_waiting;
  const youNoTimer = pcw?.you_no_timer;
  const durationSeconds = pcw?.remaining_seconds || 0;
  const cwKey = pcw ? `${pcw.discarder_seat}-${pcw.tile}` : null;

  const handleClick = (a) => {
    switch (a) {
      case 'roll_dice': return rollDice();
      case 'draw_front': return drawFront();
      case 'draw_back': return drawBack();
      case 'hu': return showSelfHu ? declareSelfHu() : claim('hu');
      case 'peng': return claim('peng');
      case 'chi': return setPicker('chi');
      case 'gang_open': return claim('gang_open');
      case 'declare_concealed_gang': return setPicker('concealed');
      case 'declare_added_gang': return setPicker('added');
      case 'next_hand': return nextHand();
      default: return null;
    }
  };

  const eligibleTiles = picker === 'concealed'
    ? (state.you.concealed_gang_tiles || [])
    : picker === 'added'
    ? (state.you.added_gang_tiles || [])
    : [];

  const chiCombos = pcw?.chi_combos || [];

  const onPickTile = (tile_id) => {
    if (picker === 'concealed') declareConcealedGang(tile_id);
    else if (picker === 'added') declareAddedGang(tile_id);
    setPicker(null);
  };

  const onPickChiCombo = (combo) => {
    claimDecision('chi', combo);
    setPicker(null);
  };

  // Claim window UI (viewer is not the discarder, and window is open).
  if (inClaimWindow && !picker) {
    if (youDecided) {
      // Quietly show nothing while we wait for the window to fully resolve.
      return null;
    }

    const yourOptions = pcw?.your_options || [];

    const handleClaimWindowClick = (opt) => {
      if (opt === 'chi') {
        if (chiCombos.length === 1) return onPickChiCombo(chiCombos[0]);
        // Chi is only ever offered to the next player, who is a no-timer seat,
        // so there's no auto-pass to suspend — just open the combo picker.
        if (!youNoTimer && !youWaiting) claimWait(true);
        setPicker('chi');
      } else {
        claimDecision(opt);
      }
    };

    return (
      <>
        {yourOptions.map((opt) => (
          <TimedButton
            key={`${opt}-${cwKey}`}
            durationSeconds={durationSeconds}
            onClick={() => handleClaimWindowClick(opt)}
          >
            {LABELS[opt] || opt}
          </TimedButton>
        ))}
        {youNoTimer ? (
          <TimedButton
            key={`pass-${cwKey}`}
            durationSeconds={0}
            onClick={() => claimDecision('pass')}
          >
            {LABELS.pass}
          </TimedButton>
        ) : (
          <TimedButton
            key={`wait-${cwKey}`}
            durationSeconds={durationSeconds}
            className={youWaiting ? 'wait-active' : ''}
            onClick={() => claimWait(!youWaiting)}
          >
            {youWaiting ? 'Stop waiting' : 'Wait'}
          </TimedButton>
        )}
      </>
    );
  }

  // Chi picker (within claim window).
  if (inClaimWindow && picker === 'chi') {
    // Cancelling returns to the regular claim-window buttons (the next player
    // is a no-timer seat, so they can still peng/hu/etc. or explicitly Pass).
    const onCancelChi = () => setPicker(null);
    return (
      <>
        <div className="kong-picker">
          <span className="picker-label">Pick the two tiles to chi with:</span>
          {chiCombos.length === 0 ? (
            <span className="empty">(no chi combos)</span>
          ) : (
            chiCombos.map((combo, i) => (
              <span
                key={i}
                className="chi-combo"
                onClick={() => onPickChiCombo(combo)}
              >
                {combo.map((tid, j) => (
                  <img key={j} className="picker-tile" src={tileImageUrl(tid)} alt="" />
                ))}
              </span>
            ))
          )}
          <button className="cancel" onClick={onCancelChi}>Cancel</button>
        </div>
      </>
    );
  }

  // Normal turn UI (no claim window for this viewer).
  return (
    <>
      {!picker && (
        <>
          {buttons.map((a) => (
            <button key={a} onClick={() => handleClick(a)}>
              {LABELS[a] || a}
            </button>
          ))}
        </>
      )}
      {picker && picker !== 'chi' && (
        <div className="kong-picker">
          <span className="picker-label">
            Pick a tile to {picker === 'concealed' ? 'concealed-kong' : 'add-kong'}:
          </span>
          {eligibleTiles.length === 0 ? (
            <span className="empty">(no eligible tiles)</span>
          ) : (
            eligibleTiles.map((tid) => (
              <img
                key={tid}
                className="picker-tile"
                src={tileImageUrl(tid)}
                onClick={() => onPickTile(tid)}
                alt=""
              />
            ))
          )}
          <button className="cancel" onClick={() => setPicker(null)}>Cancel</button>
        </div>
      )}
      {picker === 'chi' && (
        <div className="kong-picker">
          <span className="picker-label">Pick the two tiles to chi with:</span>
          {chiCombos.length === 0 ? (
            <span className="empty">(no chi combos)</span>
          ) : (
            chiCombos.map((combo, i) => (
              <span
                key={i}
                className="chi-combo"
                onClick={() => onPickChiCombo(combo)}
              >
                {combo.map((tid, j) => (
                  <img key={j} className="picker-tile" src={tileImageUrl(tid)} alt="" />
                ))}
              </span>
            ))
          )}
          <button className="cancel" onClick={() => setPicker(null)}>Cancel</button>
        </div>
      )}
    </>
  );
}
