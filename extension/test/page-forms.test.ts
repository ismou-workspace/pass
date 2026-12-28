import { beforeEach, describe, expect, it } from 'vitest';
import { submissionOf } from '../src/content/capture';
import { fillForm, mayFill, setFieldValue } from '../src/content/fill';
import { type PageForm, scanForms } from '../src/content/page-forms';

/** jsdom lays nothing out: every field counts as shown. */
const shown = () => true;

function page(html: string, title = ''): PageForm[] {
  document.title = title;
  document.body.innerHTML = html;
  return scanForms(document, { isVisible: shown });
}

const kinds = (form: PageForm | undefined) => form?.fields.map((field) => field.kind);

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('reading forms', () => {
  it('finds a sign-in form by its autocomplete, and its fields', () => {
    const [form] = page(`
      <form><input autocomplete="username" name="u"><input type="password" autocomplete="current-password"><button>Continue</button></form>`);
    expect(form?.kind).toBe('sign-in');
    expect(kinds(form)).toEqual(['username', 'password']);
  });

  it('finds a sign-in form without any hint: a text field before a password', () => {
    const [form] = page(
      `<form><input type="text" id="x1"><input type="password" id="x2"><button>Go</button></form>`,
    );
    expect(form?.kind).toBe('sign-in');
    expect(kinds(form)).toEqual(['username', 'password']);
  });

  it('tells a sign-up by its words, its two passwords, or its new-password', () => {
    const [byWords] = page(`
      <form><h2>Create your account</h2><input type="email" name="email"><input type="password" name="pw"><button>Sign up</button></form>`);
    expect(byWords?.kind).toBe('sign-up');
    expect(kinds(byWords)).toEqual(['email', 'new-password']);

    const [byConfirm] = page(
      `<form><input name="login"><input type="password"><input type="password"><button>OK</button></form>`,
    );
    expect(byConfirm?.kind).toBe('sign-up');
    expect(kinds(byConfirm)).toEqual(['username', 'new-password', 'new-password']);

    const [inFrench] = page(`
      <form><input name="prenom" placeholder="Prénom"><input type="email" name="courriel"><input type="password"><button>Créer mon compte</button></form>`);
    expect(inFrench?.kind).toBe('sign-up');
    expect(kinds(inFrench)).toEqual(['given-name', 'email', 'new-password']);
  });

  it('tells a password change: its current password stays, the others are new', () => {
    const [form] = page(`
      <form><input type="password" autocomplete="current-password"><input type="password" autocomplete="new-password"><input type="password" autocomplete="new-password"></form>`);
    expect(form?.kind).toBe('password-change');
    expect(kinds(form)).toEqual(['password', 'new-password', 'new-password']);
  });

  it('takes the first step of a sign-in, a lone identifier, and leaves newsletters alone', () => {
    const [step] = page(
      `<form><label for="e">Email</label><input id="e" type="email"><button>Sign in</button></form>`,
      'Log in',
    );
    expect(step?.kind).toBe('sign-in');
    expect(
      page(
        `<form><input type="email" placeholder="Your email"><button>Subscribe</button></form>`,
        'News',
      ),
    ).toEqual([]);
  });

  it('finds second-factor codes, cards and identities', () => {
    expect(page(`<form><input autocomplete="one-time-code"></form>`)[0]?.kind).toBe('otp');
    expect(
      page(`<form><input name="totp_code" inputmode="numeric"><button>Verify</button></form>`)[0]
        ?.kind,
    ).toBe('otp');
    const [card] = page(`
      <form><input autocomplete="cc-name"><input name="cardnumber"><input placeholder="MM / YY" name="exp-date"><input name="cvc"></form>`);
    expect(card?.kind).toBe('card');
    expect(kinds(card)).toEqual(['cc-name', 'cc-number', 'cc-exp', 'cc-csc']);
    const [identity] = page(`
      <form><input name="firstname"><input name="lastname"><input name="address1"><input name="zip"><input name="city"></form>`);
    expect(identity?.kind).toBe('identity');
    expect(kinds(identity)).toEqual([
      'given-name',
      'family-name',
      'address-line1',
      'postal-code',
      'address-level2',
    ]);
  });

  it('skips what is not to fill: searches, hidden and disabled fields', () => {
    expect(
      page(`<form><input type="search" name="q"><input type="hidden" name="user"></form>`),
    ).toEqual([]);
    expect(
      page(`<form><input name="user" disabled><input type="password" disabled></form>`),
    ).toEqual([]);
  });
});

describe('filling', () => {
  it('sets values as typing would: the page hears input and change', () => {
    document.body.innerHTML = '<input id="field">';
    const input = document.getElementById('field') as HTMLInputElement;
    const heard: string[] = [];
    input.addEventListener('input', () => heard.push(`input:${input.value}`));
    input.addEventListener('change', () => heard.push(`change:${input.value}`));
    setFieldValue(input, 'ada');
    expect(heard).toEqual(['input:ada', 'change:ada']);
  });

  it('picks the option of a select, however it is written', () => {
    document.body.innerHTML =
      '<select id="month"><option value="">--</option><option value="3">March</option></select>';
    const select = document.getElementById('month') as HTMLSelectElement;
    setFieldValue(select, '03');
    expect(select.value).toBe('3');
  });

  it('fills a login only in a frame of its own site', () => {
    const [form] = page(`<form><input autocomplete="username"><input type="password"></form>`);
    if (!form) throw new Error('No form.');
    const values = { username: 'ada', email: 'ada@example.com', password: 'secret' };
    expect(fillForm(form, values, ['https://example.com'], 'https://evil.net/login')).toBe(0);
    expect(fillForm(form, values, ['https://example.com'], 'https://login.example.com/')).toBe(2);
    expect(form.fields.map((field) => field.element.value)).toEqual(['ada', 'secret']);
    expect(mayFill(null, 'https://anywhere.net')).toBe(true);
  });
});

describe('what a page sends', () => {
  it('reads a sign-in’s login and a password change’s two passwords', () => {
    const [signIn] = page(
      `<form><input autocomplete="username" value="ada"><input type="password" value="pw1"></form>`,
    );
    expect(signIn && submissionOf(signIn)).toEqual({
      form: 'sign-in',
      username: 'ada',
      email: '',
      password: 'pw1',
      previousPassword: '',
    });
    const [change] = page(`
      <form><input type="password" autocomplete="current-password" value="old"><input type="password" autocomplete="new-password" value="new"><input type="password" autocomplete="new-password" value="new"></form>`);
    expect(change && submissionOf(change)).toMatchObject({
      password: 'new',
      previousPassword: 'old',
    });
  });

  it('reads nothing from a form without a password', () => {
    const [form] = page(
      `<form><input autocomplete="username" value="ada"><button>Next</button></form>`,
      'Sign in',
    );
    expect(form && submissionOf(form)).toBeUndefined();
  });
});
