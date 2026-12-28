import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// A whole app renders, and its key is imported, before anything shows.
configure({ asyncUtilTimeout: 10_000 });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= Observer as typeof ResizeObserver;

// Node's `BroadcastChannel` reaches every worker: one test's lock would lock another's page.
const channels = new Set<Channel>();
class Channel {
  onmessage: ((event: MessageEvent) => void) | null = null;
  readonly name: string;
  constructor(name: string) {
    this.name = name;
    channels.add(this);
  }
  postMessage(data: unknown) {
    for (const other of channels) {
      if (other === this || other.name !== this.name) continue;
      queueMicrotask(() => other.onmessage?.(new MessageEvent('message', { data })));
    }
  }
  close() {
    channels.delete(this);
  }
}
globalThis.BroadcastChannel = Channel as unknown as typeof BroadcastChannel;

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.open = false;
};
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
