import ReactDOM from 'react-dom';
import { act, Simulate } from 'react-dom/test-utils';
import { GamePage } from './GamePage';
import { socket, declareSelfHu, claimDecision } from '../api';

jest.mock('../api', () => ({
  socket: { on: jest.fn(), off: jest.fn() },
  declareSelfHu: jest.fn(), claimDecision: jest.fn(),
}));
jest.mock('react-router', () => ({ useHistory: () => ({}), useLocation: () => ({}) }));
jest.mock('./game/PerimeterWall', () => ({ PerimeterWall: () => null }));

test('Feel hides the draw until release and Auto-Hu takes priority for both types of win', () => {
  window.AudioContext = class {};
  window.fetch = () => Promise.reject();
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: jest.fn() });
  const root = document.createElement('div');
  act(() => { ReactDOM.render(<GamePage />, root); });
  const update = socket.on.mock.calls.find(([name]) => name === 'state_update')[1];
  const base = {
    phase: 'PLAYING', others: [], available_actions: [], event_log: [],
    you: { seat: 0, hand: [1], flowers: [], melds: [] },
  };
  const draw = {
    ...base, current_turn_seat: 0, available_actions: ['discard', 'hu'],
    you: { ...base.you, hand: [1, 0], drawn_tile: 0, ready: true },
    event_log: [{ seat: 0, kind: 'draw_front', tile: 0 }],
  };
  act(() => update(base));
  expect(root.querySelectorAll('input')).toHaveLength(1);
  act(() => root.querySelector('input').click());
  act(() => update(draw));
  expect(root.querySelectorAll('.hand-row img')).toHaveLength(1);
  expect(root.querySelector('.event-tile')).toBeNull();
  expect(root.querySelector('.action-bar button')).toBeNull();
  act(() => Simulate.lostPointerCapture(root.querySelector('canvas')));
  expect(root.querySelectorAll('.hand-row img')).toHaveLength(2);
  expect(root.querySelector('.action-bar button').textContent).toBe('Hu!');
  act(() => root.querySelectorAll('input')[1].click());
  act(() => update({ ...draw }));
  expect(declareSelfHu).toHaveBeenCalledTimes(1);
  act(() => update({ ...base, you: { ...base.you, ready: true },
    pending_claim_window: { your_options: ['hu'], you_no_timer: true } }));
  expect(claimDecision).toHaveBeenCalledWith('hu');
  act(() => { ReactDOM.unmountComponentAtNode(root); });
  jest.restoreAllMocks();
});
