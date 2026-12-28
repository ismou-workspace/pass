import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchSubmissions } from '../src/content/capture';
import { targetForm } from '../src/content/fill';
import { scanForms } from '../src/content/page-forms';
import type { Submission } from '../src/shared/protocol';

const scan = () => scanForms(document, { isVisible: () => true });

const SIGN_IN = `<form id="f"><input autocomplete="username" id="u"><input type="password" id="p" autocomplete="current-password"><button id="go" type="button">Go</button></form>`;

let stop: (() => void) | undefined;
let told: Submission[];

function watch() {
  told = [];
  stop = watchSubmissions(document, scan, (submission) => told.push(submission));
}

function type(id: string, value: string) {
  (document.getElementById(id) as HTMLInputElement).value = value;
}

beforeEach(() => {
  document.body.innerHTML = SIGN_IN;
});

// The listeners sit on the shared document: another file must never hear them.
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('hearing a login being sent', () => {
  it('tells a click on the form’s button, once, with what was typed', () => {
    watch();
    type('u', ' ada ');
    type('p', 'hunter2');
    document.getElementById('go')?.click();
    expect(told).toEqual([
      { form: 'sign-in', username: 'ada', email: '', password: 'hunter2', previousPassword: '' },
    ]);
  });

  it('tells Enter in a field, and does not tell the same login again within seconds', () => {
    vi.useFakeTimers();
    watch();
    type('u', 'ada');
    type('p', 'hunter2');
    const enter = () =>
      document
        .getElementById('p')
        ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    enter();
    document.getElementById('go')?.click();
    expect(told).toHaveLength(1);
    vi.advanceTimersByTime(6_000);
    enter();
    expect(told).toHaveLength(2);
  });

  it('says nothing for an empty password, and nothing once stopped', () => {
    watch();
    type('u', 'ada');
    document.getElementById('go')?.click();
    expect(told).toEqual([]);
    type('p', 'hunter2');
    stop?.();
    document.getElementById('go')?.click();
    expect(told).toEqual([]);
  });
});

describe('choosing the form to fill', () => {
  it('prefers the form holding the focused field, then the first that can take a value', () => {
    document.body.innerHTML = `
      <form><input type="text" autocomplete="cc-number" id="card"><input autocomplete="cc-name"></form>${SIGN_IN}`;
    const forms = scan();
    const login = forms.find((form) => form.kind === 'sign-in');
    const card = forms.find((form) => form.fields.some((field) => field.kind === 'cc-number'));
    expect(login && card).toBeTruthy();
    expect(targetForm(forms, { password: 'x' }, null)).toBe(login);
    expect(targetForm(forms, { password: 'x' }, document.getElementById('card'))).toBe(card);
    expect(targetForm(forms, {}, null)).toBeUndefined();
  });
});
