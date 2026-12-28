import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIPBOARD_TTL_MS, useSecretClipboard } from '../src/items/use-secret-clipboard';

describe('useSecretClipboard', () => {
  const writeText = vi.fn(async (_value: string) => {});
  const hasFocus = vi.spyOn(document, 'hasFocus');

  beforeEach(() => {
    vi.useFakeTimers();
    writeText.mockClear();
    hasFocus.mockReturnValue(true);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  it('empties the clipboard 30 seconds after a copy, even once the screen is gone', async () => {
    const cleared = vi.fn();
    const { result, unmount } = renderHook(() => useSecretClipboard(cleared));
    await act(() => result.current('secret'));
    unmount();
    await vi.advanceTimersByTimeAsync(CLIPBOARD_TTL_MS - 1);
    expect(writeText).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(writeText).toHaveBeenLastCalledWith('');
    expect(cleared).toHaveBeenCalledOnce();
  });

  it('waits for the focus to come back', async () => {
    const cleared = vi.fn();
    const { result } = renderHook(() => useSecretClipboard(cleared));
    await act(() => result.current('secret'));
    hasFocus.mockReturnValue(false);
    await vi.advanceTimersByTimeAsync(CLIPBOARD_TTL_MS);
    expect(writeText).toHaveBeenCalledTimes(1);
    hasFocus.mockReturnValue(true);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenLastCalledWith('');
    expect(cleared).toHaveBeenCalledOnce();
  });

  it('gives a second copy its own 30 seconds', async () => {
    const { result } = renderHook(() => useSecretClipboard());
    await act(() => result.current('one'));
    await vi.advanceTimersByTimeAsync(20_000);
    await act(() => result.current('two'));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(writeText).toHaveBeenLastCalledWith('two');
  });
});
