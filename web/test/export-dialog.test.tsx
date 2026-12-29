import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { login, PASSWORD, renderPassApp, submit, type } from './support/pass-app';

describe('exporting', () => {
  it('writes no file without the master password', async () => {
    const made = vi.fn(() => 'blob:pass');
    URL.createObjectURL = made;
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await renderPassApp({ path: '/settings', items: [login('Acme')] });
    // The settings row says what it does and the words after it: Export, Requires your password.
    fireEvent.click(await screen.findByRole('button', { name: /^Export/ }));
    const field = await screen.findByLabelText('Master password');
    type(field, 'not the password');
    submit(field);
    // The password is hashed first: slow on a busy machine.
    const refused = await screen.findByText('Incorrect master password.', {}, { timeout: 10_000 });
    expect(refused).toBeTruthy();
    expect(made).not.toHaveBeenCalled();
    type(field, PASSWORD);
    submit(field);
    await waitFor(() => expect(made).toHaveBeenCalledOnce(), { timeout: 10_000 });
  });
});
