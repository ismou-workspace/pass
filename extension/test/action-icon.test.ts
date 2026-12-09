import { describe, expect, it } from 'vitest';
import { countLabel } from '../src/background/action-icon';

describe('the toolbar icon’s mark', () => {
  it('shows a count in one character, two past nine', () => {
    expect(countLabel(1)).toBe('1');
    expect(countLabel(9)).toBe('9');
    expect(countLabel(12)).toBe('9+');
  });
});
