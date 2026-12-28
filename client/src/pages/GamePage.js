import { useEffect, useRef, useState } from 'react';
import { useHistory, useLocation } from 'react-router';
import { FeelTile } from "./game/FeelTile";
import { socket, authSocket, claimDecision, declareSelfHu } from '../api';
import { Scoreboard } from './game/Scoreboard';
import { PerimeterWall } from './game/PerimeterWall';
import { CenterDiscards } from './game/CenterDiscards';
import { PlayerSection } from './game/PlayerSection';
import { ActionBar } from './game/ActionBar';
import { SettlementModal } from './game/SettlementModal';
import { DiceRoll } from './game/DiceRoll';
import { EventLog } from './game/EventLog';
import './GamePage.scss';

export function GamePage() {
  const history = useHistory();
  const { code } = useLocation().state || {};

  const [state, setState] = useState(null);
  const [dice, setDice] = useState(null);
  const [settlement, setSettlement] = useState(null);
  const [dealing, setDealing] = useState(null);
  const [connState, setConnState] = useState('connected');  // 'connected' | 'reconnecting'

  // Sound effects via Web Audio API so we can boost gain (the source wavs are
  // quieter than the UI calls for). Declared BEFORE the socket-subscription
  // effect so that effect's closure can see them.
  const audioCtx = useRef(null);
  const buffers = useRef({});           // { click: AudioBuffer, shuffle: AudioBuffer }
  const prevLogLen = useRef(0);

  const ensureContext = () => {
    if (!audioCtx.current) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx.current = new Ctx();
    }
    if (audioCtx.current.state === 'suspended') {
      audioCtx.current.resume().catch(() => {});
    }
    return audioCtx.current;
  };

  const loadBuffer = (name, url) => {
    if (buffers.current[name]) return;
    const ctx = ensureContext();
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((ab) => ctx.decodeAudioData(ab))
      .then((buf) => { buffers.current[name] = buf; })
      .catch(() => {});
  };

  const playSound = (name, gainValue = 4.0) => {
    const ctx = ensureContext();
    const buf = buffers.current[name];
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = gainValue;
    src.connect(gain).connect(ctx.destination);
    try { src.start(0); } catch (_) {}
  };

  useEffect(() => {
    if (!socket) {
      history.replace('/');
      return;
    }
    if (code) authSocket(code);

    socket.on('state_update', (s) => setState(s));
    socket.on('dice_rolled', (d) => {
      setDice(d);
      setTimeout(() => setDice(null), 1500);
      // Tile-shuffle sound fires here (start of a new round).
      playSound('shuffle', 2.0);
    });
    socket.on('dealing_step', (d) => setDealing(d));
    socket.on('hand_settlement', (s) => setSettlement(s));
    // socket.io reconnects on its own. Don't kick the user off the game page
    // on a transient drop — flip a banner instead, and re-auth when the
    // socket comes back so the server rebinds the new sid to our player_id.
    socket.on('disconnect', (reason) => {
      // 'io client disconnect' fires when WE explicitly disconnect; in that
      // case there's nothing to reconnect to and bouncing to '/' is correct.
      if (reason === 'io client disconnect') {
        history.replace('/');
        return;
      }
      setConnState('reconnecting');
    });
    socket.on('connect', () => {
      // Fires on both initial connect and every successful reconnect.
      if (code) authSocket(code);
      setConnState('connected');
    });

    return () => {
      socket.off('state_update');
      socket.off('dice_rolled');
      socket.off('dealing_step');
      socket.off('hand_settlement');
      socket.off('disconnect');
      socket.off('connect');
    };
  }, []);

  useEffect(() => {
    if (state && state.phase !== 'SETTLEMENT' && settlement) {
      setSettlement(null);
    }
  }, [state?.phase]);

  useEffect(() => {
    loadBuffer('click', '/sounds/click.wav');
    loadBuffer('shuffle', '/sounds/shuffle.wav');
    // Browsers require a user gesture before audio plays — install a one-shot
    // resume on the first pointerdown/keydown anywhere on the page.
    const unlock = () => {
      ensureContext();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    return () => {
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
    };
  }, []);

  // Play click on discards / claims.
  useEffect(() => {
    const log = state?.event_log || [];
    if (log.length > prevLogLen.current) {
      const last = log[log.length - 1];
      const SOUND_KINDS = new Set([
        'discard', 'chi', 'peng',
        'gang_open', 'gang_concealed', 'gang_added',
      ]);
      if (last && SOUND_KINDS.has(last.kind)) {
        playSound('click', 5.0);
      }
    }
    prevLogLen.current = log.length;
  }, [state?.event_log?.length]);

  const [feel, setFeel] = useState(false);
  const [auto, setAuto] = useState(false);
  const [revealed, setRevealed] = useState(null);
  const log = state?.event_log || [];
  const last = log[log.length - 1];
  const drawn = state?.you.drawn_tile;
  const drawing = drawn != null && last?.seat === state.you.seat &&
    ['draw_front', 'draw_back'].includes(last.kind) && state.available_actions.includes('discard');
  const ready = state?.you.ready;
  const autoHu = ready && auto;
  const hidden = drawing && feel && !autoHu && revealed !== log.length;
  const pending = state?.pending_claim_window;
  const win = pending ? pending.your_options.includes('hu') : state?.available_actions.includes('hu');
  const sent = useRef(null);

  useEffect(() => {
    if (!drawing) setRevealed(null);
    else if (!hidden) setRevealed(log.length);
    if (!ready) setAuto(false);
    if (!autoHu || !win) {
      sent.current = null;
    } else if (sent.current !== log.length) {
      sent.current = log.length;
      if (pending) claimDecision('hu');
      else declareSelfHu();
    }
  }, [drawing, hidden, log.length, ready, autoHu, win, pending]);

  if (!state) {
    return <div id="game-page"><p>Connecting…</p></div>;
  }

  // Keep the draw out of the hand, event log and action hints until release.
  const visible = hidden ? {
    ...state, available_actions: [], event_log: log.slice(0, -1),
    you: { ...state.you, hand: state.you.hand.slice(0, -1), drawn_tile: null },
  } : state;

  return (
    <div id="game-page">
      {connState === 'reconnecting' && (
        <div className="reconnect-banner">Reconnecting…</div>
      )}
      <div id="left-rail">
        <aside id="status-panel">
          <h4>Status</h4>
          <div className="status-row">
            <span className="label">Round:</span>
            <span className="value">{state.round_wind}</span>
          </div>
          <div className="status-row">
            <span className="label">Streak:</span>
            <span className="value">{state.dealer_streak}</span>
          </div>
          <div className="status-row">
            <span className="label">Phase:</span>
            <span className="value">{state.phase}</span>
          </div>
          <div className="status-row">
            <span className="label">Turn:</span>
            <span className={`value ${state.current_turn_seat === state.you.seat ? 'turn-self' : ''}`}>
              {state.current_turn_seat === state.you.seat ? 'YOU' : `seat ${state.current_turn_seat}`}
            </span>
          </div>
          <div className="status-row">
            <span className="label">Actions:</span>
            <span className="value">{(visible.available_actions || []).join(', ') || '(none)'}</span>
          </div>
        </aside>

        <Scoreboard state={state} />
        <EventLog state={visible} />
      </div>

      {state.pending_claim_window?.is_robbing_kong_window && (
        <div className="robbing-kong-banner">
          抢杠 — Rob the kong! Click Hu if you can win on this tile.
        </div>
      )}

      {state.pending_claim_window?.waiters?.length > 0 &&
       !state.pending_claim_window.you_waiting &&
       state.pending_claim_window.waiter_usernames?.length > 0 && (
        <div className="wait-banner">
          Waiting for: {state.pending_claim_window.waiter_usernames.join(", ")}
        </div>
      )}

      <PerimeterWall state={state} />
      <CenterDiscards state={state} />

      <PlayerSection state={visible} viewer="self" />
      {state.others.map((o) => (
        <PlayerSection key={o.seat} state={state} viewer={o.seat} other={o} />
      ))}

      {hidden && <FeelTile key={log.length} tile={drawn} reveal={() => setRevealed(log.length)} />}
      <ActionBar state={visible}>
        {state.phase === 'PLAYING' && <>
          <label><input type="checkbox" role="switch" checked={feel} disabled={autoHu}
            onChange={e => setFeel(e.target.checked)} /> Feel</label>
          {ready && <label><input type="checkbox" role="switch" checked={auto}
            onChange={e => setAuto(e.target.checked)} /> Auto-Hu</label>}
        </>}
      </ActionBar>

      {dice && <DiceRoll dice={dice} />}

      {settlement && (
        <SettlementModal
          settlement={settlement}
          state={state}
          isNextDealer={state.you.seat === settlement.next_dealer_seat}
          onDismiss={() => setSettlement(null)}
        />
      )}
    </div>
  );
}
