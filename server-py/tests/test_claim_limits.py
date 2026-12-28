import time

import pytest

from server.hand import Hand
from server.protocol import AvailableAction, HandPhase
from server.serialize import _ready
from subterfuge.env.action_space import get_action_mask
from subterfuge.types import Action, ActionType, TurnPhase


def window(tiles, discard):
    hand = Hand(dealer_seat=0, round_wind_index=0, dealer_streak=0, seed=42)
    hand.phase = HandPhase.PLAYING
    game = hand.game
    for tile in tiles:
        game.players[1].add_tile(tile)
    game.phase = TurnPhase.CLAIM_WINDOW
    game.last_discard_player = 0
    game.last_discard = discard
    hand.open_claim_window(0, discard)
    return hand


@pytest.mark.parametrize("kind,tiles,combo", [
    ("chi", [0, 1, 2, 8], [1, 2]),
    ("peng", [0, 0, 0, 8], None),
])
def test_claim_blocks_same_discard_in_model_and_game(kind, tiles, combo):
    hand = window(tiles, 0)
    hand.apply_claim(1, kind, combo)
    mask = get_action_mask(hand.game, 1)
    assert not mask[0] and mask[8]
    with pytest.raises(ValueError):
        hand.apply_discard(0)
    hand.apply_discard(8)
    assert hand.game.players[1].forbidden_discard is None


@pytest.mark.parametrize("draw,allowed", [(6, False), (3, True)])
def test_pass_seven_bamboo_then_draw(draw, allowed):
    hand = window([4, 5, 9, 10, 11, 12, 13, 14, 18, 19, 20, 27, 27, 27, 28, 28], 6)
    game = hand.game
    assert _ready(hand, 1)
    assert AvailableAction.HU in hand.available_actions(1)
    hand.record_claim_decision(1, {"action": "pass"})
    assert not hand.available_actions(1)
    hand.close_claim_window_no_winner()
    game.players[1].add_tile(draw)
    game.phase = TurnPhase.DISCARD
    assert _ready(hand, 1)
    assert (AvailableAction.HU in hand.available_actions(1)) == allowed
    if not allowed:
        with pytest.raises(ValueError):
            hand.declare_self_hu()
    hand.apply_discard(draw)
    assert not game.players[1].passed_tiles


def test_training_pass_only_restricts_players_with_options():
    hand = window([0, 1, 2, 8], 0)
    game = hand.game
    game.resolve_claim_window({i: Action(ActionType.PASS, player=i) for i in (1, 2, 3)})
    assert game.players[1].passed_tiles == {0}
    assert not game.players[2].passed_tiles


def test_ordinary_discards_resolve_before_peng_deadline():
    hand = window([0, 0, 8, 9], 0)
    assert 4.9 < hand.claim_window_remaining_seconds() <= 5
    hand.claim_window.started_at = time.monotonic() - 0.5
    for seat in (2, 3):
        hand.record_claim_decision(seat, {"action": "pass"})
    assert not hand.claim_window_resolvable()
    hand.record_claim_decision(1, {"action": "pass"})
    assert hand.claim_window_resolvable()


@pytest.mark.asyncio
async def test_far_peng_wait_and_timeout(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from unittest.mock import AsyncMock
    from server import sockets

    hand = window([1, 2, 8, 9], 0)
    for tile in [0, 0, 8, 9]:
        hand.game.players[2].add_tile(tile)
    room = SimpleNamespace(session=SimpleNamespace(current_hand=hand), is_bot_seat=lambda seat: False)
    monkeypatch.setattr(sockets, "_broadcast_state", AsyncMock())
    cw = hand.claim_window
    tasks = []
    create_task = asyncio.create_task
    monkeypatch.setattr(asyncio, "create_task", lambda coro: tasks.append(create_task(coro)))
    try:
        await sockets._start_claim_window_drivers(room)
        assert cw.pending_seats == {1, 2}
        assert cw.auto_waiters == {1}
        hand.record_wait_toggle(2, True)
        timeout = create_task(sockets._auto_pass_after(room, hand, cw, 2, 0))
        tasks.append(timeout)
        await asyncio.sleep(0.01)
        assert 2 in cw.pending_seats
        hand.record_wait_toggle(2, False)
        await asyncio.wait_for(timeout, 1)
        assert cw.pending_seats == {1}
        assert hand.game.players[2].passed_tiles == {0}
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
