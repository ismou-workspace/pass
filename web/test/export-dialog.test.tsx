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
    fireEvent.click((await screen.findAllByRole('button', { name: 'Export' }))[0] as Element);
    const field = await screen.findByLabelText('Master password');
    type(field, 'not the password');
    submit(field);
    expect(await screen.findByText('Incorrect master password.')).toBeTruthy();
    expect(made).not.toHaveBeenCalled();
    type(field, PASSWORD);
    submit(field);
    await waitFor(() => expect(made).toHaveBeenCalledOnce());
  });
});
