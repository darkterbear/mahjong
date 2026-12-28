import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { ActionBar } from './ActionBar';
import { claimDecision } from '../../api';

jest.mock('../../api', () => ({ claimDecision: jest.fn() }));

test('Chi submits a unique combo immediately and offers a choice for multiple combos', () => {
  const root = document.createElement('div');
  const show = combos => {
    const state = {
      you: { seat: 1 }, current_turn_seat: 1,
      pending_claim_window: {
        tile: 2, discarder_seat: 0, your_options: ['chi'], chi_combos: combos, you_no_timer: true,
      },
    };
    act(() => { ReactDOM.render(<ActionBar state={state} />, root); });
    act(() => root.querySelector('button').click());
  };
  show([[0, 1]]);
  expect(claimDecision).toHaveBeenCalledWith('chi', [0, 1]);
  expect(root.querySelector('.kong-picker')).toBeNull();
  show([[0, 1], [1, 3]]);
  expect(claimDecision).toHaveBeenCalledTimes(1);
  const choices = root.querySelectorAll('.chi-combo');
  expect(choices).toHaveLength(2);
  act(() => choices[1].click());
  expect(claimDecision).toHaveBeenLastCalledWith('chi', [1, 3]);
  act(() => { ReactDOM.unmountComponentAtNode(root); });
});
