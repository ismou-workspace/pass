import type { FieldKind, FormKind } from '../shared/protocol';

/*
 * What a page's fields and forms are for, read from what pages say of them: `autocomplete` first,
 * then the type, names, ids, placeholders, labels and the words around (English and French).
 */

export type FillableElement = HTMLInputElement | HTMLSelectElement;

export interface PageField {
  element: FillableElement;
  kind: FieldKind;
}

export interface PageForm {
  /** The `<form>`, or the element holding fields that have none. */
  root: Element;
  kind: FormKind;
  fields: PageField[];
}

const IGNORED_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'reset',
  'image',
  'file',
  'checkbox',
  'radio',
  'range',
  'color',
  'date',
  'datetime-local',
  'month',
  'week',
  'time',
  'search',
]);

const AUTOCOMPLETE: Record<string, FieldKind> = {
  username: 'username',
  email: 'email',
  'current-password': 'password',
  'new-password': 'new-password',
  'one-time-code': 'otp',
  'cc-name': 'cc-name',
  'cc-number': 'cc-number',
  'cc-exp': 'cc-exp',
  'cc-exp-month': 'cc-exp-month',
  'cc-exp-year': 'cc-exp-year',
  'cc-csc': 'cc-csc',
  'given-name': 'given-name',
  'additional-name': 'additional-name',
  'family-name': 'family-name',
  name: 'name',
  tel: 'tel',
  'tel-national': 'tel',
  organization: 'organization',
  'street-address': 'address-line1',
  'address-line1': 'address-line1',
  'address-line2': 'address-line2',
  'address-level2': 'address-level2',
  'address-level1': 'address-level1',
  'postal-code': 'postal-code',
  country: 'country',
  'country-name': 'country',
};

/** What a field's names say, in order: the first pattern matching names it. */
const HINTS: [RegExp, FieldKind][] = [
  [
    /\b(otp|totp|2fa|mfa|one.?time|verification.?code|auth(entication|enticator)?.?code|2.?step|code.?de.?(v[ée]rification|s[ée]curit[ée]|connexion)|usage.?unique)\b/,
    'otp',
  ],
  [/\b(cvc|cvv2?|csc|card.?verification|cryptogramme|security.?code)\b/, 'cc-csc'],
  [
    /(card.?(number|num|no)|cc.?num|cardnumber|num[ée]ro.?de.?(la.?)?carte|n°.?de.?carte)/,
    'cc-number',
  ],
  [
    /(name.?on.?card|card.?holder|cardholder|titulaire|holder.?name|nom.?sur.?la.?carte)/,
    'cc-name',
  ],
  // Month and year together first: `MM / YY` names both.
  [/(exp(iry|iration)?.?date|mm\s*\/\s*(yy|aa)|valid.?thru|date.?d.?expiration)/, 'cc-exp'],
  [/(exp(iry|iration)?.?(month|mm|mois)|\bmm\b|mois.?d.?expiration)/, 'cc-exp-month'],
  [
    /(exp(iry|iration)?.?(year|yy|yyyy|ann[ée]e)|\b(yy|yyyy)\b|ann[ée]e.?d.?expiration)/,
    'cc-exp-year',
  ],
  [/\bexpir/, 'cc-exp'],
  [/(first.?name|given.?name|fore.?name|pr[ée]nom|\bfname\b)/, 'given-name'],
  [/(middle.?name|second.?pr[ée]nom)/, 'additional-name'],
  [/(last.?name|family.?name|sur.?name|nom.?de.?famille|\blname\b)/, 'family-name'],
  [/(zip|postal|post.?code|code.?postal|\bcp\b)/, 'postal-code'],
  [/(address.?(line)?.?2|addr2|compl[ée]ment|\bapt\b|apartment|suite)/, 'address-line2'],
  [/(address|adresse|street|\brue\b|addr)/, 'address-line1'],
  [/(\bcity\b|\btown\b|ville|commune|locality)/, 'address-level2'],
  [/(\bstate\b|province|r[ée]gion|county)/, 'address-level1'],
  [/(country|\bpays\b)/, 'country'],
  [/(company|organi[sz]ation|soci[ée]t[ée]|entreprise|employer)/, 'organization'],
  [/(phone|mobile|\btel\b|t[ée]l[ée]phone|portable)/, 'tel'],
  [/(e.?mail|courriel|\bmail\b)/, 'email'],
  [
    /(user.?name|user.?id|\buser\b|login|log.?in|identifiant|account|\bpseudo|nickname|handle|signin|sign.?in)/,
    'username',
  ],
  [/(full.?name|\bname\b|\bnom\b|nom.?complet)/, 'name'],
];

const SIGN_UP =
  /(sign.?up|register|registration|create.{0,12}account|join\b|get.?started|inscri|cr[ée]er.{0,12}compte|nouveau.?compte|new.?account|enroll)/;
const SIGN_IN =
  /(sign.?in|log.?in|logon|connexion|se.?connecter|connect|identifi|welcome.?back|authenticate)/;
const CHANGE =
  /(change.{0,12}password|update.{0,12}password|reset.{0,12}password|new.?password|modifier.{0,16}mot.?de.?passe|nouveau.?mot.?de.?passe|r[ée]initialiser|changer.{0,16}mot.?de.?passe)/;

/** Lower case, accents kept (the patterns allow both). */
function lower(text: string | null | undefined): string {
  return (text ?? '').toLowerCase();
}

/** The text a page shows as a field's label. */
function labelText(element: FillableElement): string {
  const labels = element.labels ? [...element.labels].map((label) => label.textContent) : [];
  const labelledBy = element
    .getAttribute('aria-labelledby')
    ?.split(/\s+/)
    .map((id) => element.ownerDocument.getElementById(id)?.textContent);
  return [...labels, ...(labelledBy ?? [])].join(' ');
}

/**
 * What the page says of a field: its names, its label, its placeholder; words split apart
 * (`totp_code`, `cardNumber` → `totp code`, `card number`).
 */
export function fieldHints(element: FillableElement): string {
  return lower(
    [
      element.getAttribute('name'),
      element.id,
      element.getAttribute('placeholder'),
      element.getAttribute('aria-label'),
      element.getAttribute('data-testid'),
      element.getAttribute('data-test'),
      labelText(element),
    ]
      .filter(Boolean)
      .join(' ')
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/[_.]+/g, ' '),
  );
}

/** What a field is for, before its form tells more; `undefined` for what Pass never fills. */
export function fieldKindOf(element: FillableElement): FieldKind | undefined {
  if (element.disabled) return undefined;
  if (element instanceof HTMLInputElement) {
    if (element.readOnly || IGNORED_TYPES.has(element.type)) return undefined;
  }
  const tokens = lower(element.getAttribute('autocomplete'))
    .split(/\s+/)
    .filter((token) => token && token !== 'on' && token !== 'off');
  for (const token of tokens.reverse()) {
    const kind = AUTOCOMPLETE[token];
    if (kind) return kind;
  }
  const type = element instanceof HTMLInputElement ? element.type : 'select';
  const hints = fieldHints(element);
  if (type === 'password') {
    if (/\b(cvc|cvv|csc)\b/.test(hints)) return 'cc-csc';
    if (HINTS[0]?.[0].test(hints)) return 'otp';
    return 'password';
  }
  for (const [pattern, kind] of HINTS) {
    if (!pattern.test(hints)) continue;
    // A select names a month, a year or a country; never a username.
    if (
      type === 'select' &&
      !['cc-exp-month', 'cc-exp-year', 'country', 'address-level1'].includes(kind)
    ) {
      continue;
    }
    return kind;
  }
  if (type === 'email') return 'email';
  if (type === 'tel') return 'tel';
  return undefined;
}

/** The words around a form: its buttons, its headings, the page's title and path. */
function formWords(root: Element): string {
  const document = root.ownerDocument;
  const buttons = [...root.querySelectorAll('button, input[type=submit], [role=button], a')]
    .slice(0, 20)
    .map((button) =>
      button instanceof HTMLInputElement ? button.value : (button.textContent ?? ''),
    );
  const headings = [...root.querySelectorAll('h1, h2, h3, legend, [role=heading]')].map(
    (heading) => heading.textContent ?? '',
  );
  const form =
    root instanceof HTMLFormElement ? [root.id, root.name, root.action, root.className] : [];
  return lower(
    [
      ...buttons,
      ...headings,
      ...form,
      document.title,
      document.defaultView?.location.pathname ?? '',
    ].join(' '),
  );
}

const IDENTITY_KINDS = new Set<FieldKind>([
  'given-name',
  'family-name',
  'name',
  'tel',
  'organization',
  'address-line1',
  'address-line2',
  'address-level2',
  'address-level1',
  'postal-code',
  'country',
]);

const CARD_KINDS = new Set<FieldKind>([
  'cc-number',
  'cc-name',
  'cc-exp',
  'cc-exp-month',
  'cc-exp-year',
  'cc-csc',
]);

/**
 * What a form is for, from its fields and its words; its fields' kinds refined by it (a sign-up's
 * passwords are new ones). `undefined`: nothing for Pass (a search, a newsletter).
 */
export function classifyForm(root: Element, found: PageField[]): PageForm | undefined {
  const fields = found.map((field) => ({ ...field }));
  const kinds = new Set(fields.map((field) => field.kind));
  const passwords = fields.filter(
    (field) => field.kind === 'password' || field.kind === 'new-password',
  );
  const words = formWords(root);
  const autocompleteOf = (field: PageField) => lower(field.element.getAttribute('autocomplete'));
  let kind: FormKind | undefined;

  if (passwords.length >= 3) kind = 'password-change';
  else if (passwords.some((field) => autocompleteOf(field).includes('new-password'))) {
    kind = passwords.some((field) => autocompleteOf(field).includes('current-password'))
      ? 'password-change'
      : 'sign-up';
  } else if (passwords.some((field) => autocompleteOf(field).includes('current-password'))) {
    kind = 'sign-in';
  } else if (passwords.length === 2) {
    kind = CHANGE.test(words) ? 'password-change' : 'sign-up';
  } else if (passwords.length === 1) {
    const signUpFields = ['given-name', 'family-name', 'tel'].some((name) =>
      kinds.has(name as FieldKind),
    );
    kind = (SIGN_UP.test(words) && !SIGN_IN.test(words)) || signUpFields ? 'sign-up' : 'sign-in';
  } else if (kinds.has('otp')) kind = 'otp';
  else if (kinds.has('cc-number') || (kinds.has('cc-csc') && kinds.has('cc-exp'))) kind = 'card';
  else if ([...kinds].filter((name) => IDENTITY_KINDS.has(name)).length >= 2) kind = 'identity';
  else if (kinds.has('username') || kinds.has('email')) {
    // A lone identifier: the first step of a sign-in, or of a sign-up; a newsletter otherwise.
    if (fields.some((field) => autocompleteOf(field).includes('username'))) kind = 'sign-in';
    else if (SIGN_IN.test(words)) kind = 'sign-in';
    else if (SIGN_UP.test(words)) kind = 'sign-up';
  }
  if (!kind) return undefined;

  // Refine: what a password field is for follows from the form.
  if (kind === 'sign-up') {
    for (const field of fields) if (field.kind === 'password') field.kind = 'new-password';
  }
  if (kind === 'password-change') {
    const current =
      passwords.find((field) => autocompleteOf(field).includes('current-password')) ?? passwords[0];
    for (const field of fields) {
      if (field.kind === 'password' && field.element !== current?.element)
        field.kind = 'new-password';
    }
  }
  // In a sign-in, a text field before the password names the account.
  if (kind === 'sign-in' && !kinds.has('username') && !kinds.has('email')) {
    const password = passwords[0]?.element;
    const candidate = [...root.querySelectorAll('input')].find(
      (input) =>
        (input.type === 'text' || input.type === '') &&
        !input.disabled &&
        password !== undefined &&
        input.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
    if (candidate) fields.unshift({ element: candidate, kind: 'username' });
  }
  // Card fields only in a card form, identity fields only in an identity or sign-up form.
  const kept = fields.filter((field) => {
    if (CARD_KINDS.has(field.kind)) return kind === 'card';
    if (IDENTITY_KINDS.has(field.kind)) return kind === 'identity' || kind === 'sign-up';
    return true;
  });
  return { root, kind, fields: kept };
}

export interface ScanOptions {
  /** Whether a field shows (jsdom lays nothing out: tests say yes). */
  isVisible?: (element: Element) => boolean;
}

export function isShown(element: Element): boolean {
  const html = element as HTMLElement;
  if (!html.isConnected || html.offsetWidth === 0 || html.offsetHeight === 0) return false;
  const style = html.ownerDocument.defaultView?.getComputedStyle(html);
  return (
    style?.visibility !== 'hidden' && style?.display !== 'none' && Number(style?.opacity ?? 1) > 0
  );
}

/** The forms of a document Pass can fill, each with its fields. */
export function scanForms(
  document: Document,
  { isVisible = isShown }: ScanOptions = {},
): PageForm[] {
  const groups = new Map<Element, PageField[]>();
  for (const element of document.querySelectorAll<FillableElement>('input, select')) {
    if (!isVisible(element)) continue;
    const kind = fieldKindOf(element);
    if (!kind) continue;
    const root =
      element.form ?? element.closest('[role=form], dialog, [role=dialog]') ?? document.body;
    groups.set(root, [...(groups.get(root) ?? []), { element, kind }]);
  }
  return [...groups].flatMap(([root, fields]) => classifyForm(root, fields) ?? []);
}
