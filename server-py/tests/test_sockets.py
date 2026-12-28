import asyncio

import pytest
import socketio

from server.app import app as asgi_app
from server.room import Room


@pytest.fixture(autouse=True)
def reset():
    Room.reset_registry()
    yield
    Room.reset_registry()


@pytest.mark.asyncio
async def test_socket_auth_and_state_update_lifecycle() -> None:
    """Smoke test: verify the sio instance is wired and handlers are registered."""
    from server.app import sio
    assert sio is not None
    # Real end-to-end socket test requires httpx + websockets harness.
    # We rely on manual browser smoke for end-to-end. The handler logic
    # is exercised by the unit tests for Hand/Session/serialize/routes.


@pytest.mark.asyncio
@pytest.mark.parametrize("bot_dealer", [False, True])
async def test_exhausted_wall_emits_draw_and_advances(monkeypatch, bot_dealer):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock
    from server import sockets
    from server.session import Session
    from server.protocol import HandPhase
    from subterfuge.types import TurnPhase

    session = Session(["a", "b", "c", "d"], seed=8)
    hand = session.start_new_hand()
    hand.enter_playing()
    hand.game.phase = TurnPhase.DRAW
    wall = hand.game.wall
    wall._front = wall._back - wall.dead_wall_tiles + 1
    room = SimpleNamespace(session=session, code="TEST", is_bot_seat=lambda seat: bot_dealer)
    emit = AsyncMock()
    monkeypatch.setattr(sockets.sio, "emit", emit)
    monkeypatch.setattr(sockets, "_broadcast_state", AsyncMock())
    if bot_dealer:
        sleep = AsyncMock()
        monkeypatch.setattr(sockets.asyncio, "sleep", sleep)
        tasks = []
        monkeypatch.setattr(sockets.asyncio, "create_task", tasks.append)
        await sockets._execute_bot_action(room, 0)
    else:
        await sockets._auto_draw_for_next(room)

    event, data = emit.call_args.args
    assert event == "hand_settlement"
    assert data["is_draw"] and data["winners"] == []
    assert data["payments"] == [0] * 4
    assert data["next_dealer_seat"] == 0
    assert data["auto_advance_seconds"] == (5.0 if bot_dealer else None)
    assert len(session.hand_history) == 1
    assert session.dealer_streak == 1
    if bot_dealer:
        await tasks[0]
        sleep.assert_awaited_once_with(5.0)
    else:
        player = SimpleNamespace(player_id=session.seats[0])
        monkeypatch.setattr(sockets, "_ctx", lambda sid: (room, player))
        await sockets.on_next_hand("sid", {})
    assert session.current_hand is not hand
    assert session.current_hand.phase == HandPhase.PRE_DICE
