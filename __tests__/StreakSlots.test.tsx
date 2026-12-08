import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { StreakSlots } from '@/components/rewards/StreakSlots';

const T = true, F = false;

// The pill needs the row's width; without this gate the checks show a frame before it.
it('stays hidden until it has measured, so the pill and the checks arrive together', () => {
  render(<StreakSlots weeks={[T, T, F, T, T, T, T, T]} current={5} size="md" />);
  const row = screen.getByLabelText(/^Played 7 of the last 8 weeks/);
  expect(StyleSheet.flatten(row.props.style).opacity).toBe(0);
  fireEvent(row, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 320, height: 36 } } });
  expect(StyleSheet.flatten(row.props.style).opacity).toBe(1);
});
