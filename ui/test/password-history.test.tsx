import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PasswordHistoryDialog } from '../src/items/password-history-dialog';

const TEN_DAYS = 10 * 86_400_000;

describe('a login’s former passwords', () => {
  it('shows each one hidden, its date under the dots, and reveals it when asked', () => {
    const old = new Date(Date.now() - TEN_DAYS).toISOString();
    render(
      <PasswordHistoryDialog
        history={[
          { password: 'Recent-Secret-1', changedAt: new Date().toISOString() },
          { password: 'Older-Secret-2', changedAt: old },
        ]}
        onCopy={vi.fn()}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText('Replaced today')).toBeTruthy();
    expect(screen.getByText(/^Replaced on \d+ \p{L}+/u)).toBeTruthy();
    expect(screen.queryByText('Recent-Secret-1')).toBeNull();
    expect(screen.queryByText('Older-Secret-2')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Show Password' })[1] as Element);
    expect(screen.getByText('Older-Secret-2')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Copy Password' })).toHaveLength(2);
  });
});
