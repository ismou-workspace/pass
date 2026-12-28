import { matchSite } from '@ismou-workspace/pass-contracts/vault';
import type { FieldKind, FillValues } from '../shared/protocol';
import type { FillableElement, PageForm } from './page-forms';

/**
 * Sets a field's value as typing would: through the element's own setter (frameworks wrapping
 * `value`, React's among them, see the change) then `input` and `change`.
 */
export function setFieldValue(element: FillableElement, value: string): void {
  if (element instanceof HTMLSelectElement) {
    const wanted = value.trim().toLowerCase();
    const option = [...element.options].find(
      (candidate) =>
        candidate.value.toLowerCase() === wanted ||
        candidate.text.trim().toLowerCase() === wanted ||
        // `03` against `3`, `2029` against `29`.
        (/^\d+$/.test(wanted) && Number(candidate.value) === Number(wanted)) ||
        (wanted.length === 4 && candidate.value === wanted.slice(2)),
    );
    if (!option) return;
    element.value = option.value;
  } else {
    element.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(element, value);
    else element.value = value;
  }
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
}

/** The value a field takes among those given. */
function valueFor(kind: FieldKind, values: FillValues): string | undefined {
  switch (kind) {
    case 'username':
      return values.username ?? values.email;
    case 'email':
      return values.email ?? values.username;
    case 'password':
      return values.password;
    case 'new-password':
      return values['new-password'];
    case 'cc-exp':
      return values['cc-exp'];
    default:
      return values[kind];
  }
}

/** Whether a login may fill this frame: one of its sites is the frame's. */
export function mayFill(sites: string[] | null, frameUrl: string): boolean {
  return sites === null || sites.some((site) => matchSite(site, frameUrl) > 0);
}

/**
 * Fills a form with the values given, in its order; answers how many fields took a value. A
 * login's values fill only a frame of its own site.
 */
export function fillForm(
  form: PageForm,
  values: FillValues,
  sites: string[] | null,
  frameUrl: string,
): number {
  if (!mayFill(sites, frameUrl)) return 0;
  let filled = 0;
  for (const field of form.fields) {
    const value = valueFor(field.kind, values);
    if (!value) continue;
    setFieldValue(field.element, value);
    filled++;
  }
  return filled;
}

/**
 * The form to fill: the one holding the focused field, else the first able to take the values
 * (a login's on a sign-in page, a card's on a checkout).
 */
export function targetForm(
  forms: PageForm[],
  values: FillValues,
  active: Element | null,
): PageForm | undefined {
  const holding = forms.find((form) => form.fields.some((field) => field.element === active));
  if (holding) return holding;
  return forms.find((form) => form.fields.some((field) => valueFor(field.kind, values)));
}
