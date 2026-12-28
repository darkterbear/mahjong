import ReactDOM from 'react-dom';
import { act, Simulate } from 'react-dom/test-utils';
import { PlayerSection } from './PlayerSection';
import { discard } from '../../api';

jest.mock('../../api', () => ({discard: jest.fn()}));

test('only an upward drop in the target discards a playable tile', () => {
  const root = document.createElement('div');
  const state = {
    available_actions: ['discard'], current_turn_seat: 0,
    you: {seat: 0, hand: [0, 1], forbidden_discard: 1, flowers: [], melds: []},
  };
  act(() => { ReactDOM.render(<PlayerSection state={state} viewer="self" />, root); });
  const tile = root.querySelector('.playable');
  tile.setPointerCapture = jest.fn();
  const down = {isPrimary: true, pointerId: 1, button: 0, clientX: 75, clientY: 200};
  const up = {...down, clientY: 70};
  const start = () => {
    act(() => Simulate.pointerDown(tile, down));
    root.querySelector('.hand-discard').getBoundingClientRect = () =>
      ({ top: 0, bottom: 100, left: 10, right: 150 });
  };
  act(() => Simulate.pointerDown(root.querySelector('.blocked'), down));
  expect(root.querySelector('.hand-discard')).toBeNull();
  start();
  act(() => Simulate.pointerUp(tile, down));
  act(() => Simulate.click(tile));
  start();
  act(() => Simulate.pointerUp(tile, {...up, clientX: 170}));
  start();
  act(() => Simulate.pointerCancel(tile, up));
  expect(discard).not.toHaveBeenCalled();
  start();
  act(() => Simulate.pointerMove(tile, up));
  expect(root.querySelector('.hand-discard.active')).toBeTruthy();
  act(() => Simulate.pointerUp(tile, up));
  expect(discard).toHaveBeenCalledWith(0);
  expect(discard).toHaveBeenCalledTimes(1);
  expect(root.querySelector('.hand-discard')).toBeNull();
  act(() => { ReactDOM.unmountComponentAtNode(root); });
});
