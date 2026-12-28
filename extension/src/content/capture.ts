import type { Submission } from '../shared/protocol';
import type { PageForm } from './page-forms';

/** What a login form holds as it is sent: undefined when it holds no password. */
export function submissionOf(form: PageForm): Submission | undefined {
  if (form.kind !== 'sign-in' && form.kind !== 'sign-up' && form.kind !== 'password-change') {
    return undefined;
  }
  const values = (kind: string) =>
    form.fields
      .filter((field) => field.kind === kind)
      .map((field) => field.element.value.trim())
      .filter(Boolean);
  const current = values('password')[0] ?? '';
  const fresh = values('new-password')[0] ?? '';
  const password = form.kind === 'sign-in' ? current : fresh || current;
  if (!password) return undefined;
  const email = values('email')[0] ?? '';
  const username = values('username')[0] ?? '';
  return {
    form: form.kind,
    username,
    email,
    password,
    previousPassword: form.kind === 'password-change' ? current : '',
  };
}

/** Elements sending a form: its submit buttons, and buttons that look like them. */
const SUBMITTERS = 'button, input[type=submit], input[type=image], [role=button]';

/**
 * Hears logins being sent: a form's submission, a click on its button (pages sending by script
 * never submit), Enter in one of its fields. Each login is told once.
 */
export function watchSubmissions(
  document: Document,
  formsNow: () => PageForm[],
  onSubmission: (submission: Submission) => void,
): () => void {
  let last = '';
  let lastAt = 0;

  const tell = (form: PageForm | undefined) => {
    const submission = form && submissionOf(form);
    if (!submission) return;
    const key = `${submission.username}\n${submission.email}\n${submission.password}`;
    if (key === last && Date.now() - lastAt < 5_000) return;
    last = key;
    lastAt = Date.now();
    onSubmission(submission);
  };
  const formOf = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return undefined;
    return formsNow().find(
      (form) =>
        form.root.contains(target) ||
        form.fields.some((field) => field.element === target || field.element.form === target),
    );
  };

  const onSubmit = (event: Event) => tell(formOf(event.target));
  const onClick = (event: MouseEvent) => {
    const submitter = event.target instanceof Element ? event.target.closest(SUBMITTERS) : null;
    if (submitter) tell(formOf(submitter));
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter') tell(formOf(event.target));
  };
  document.addEventListener('submit', onSubmit, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  return () => {
    document.removeEventListener('submit', onSubmit, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKey, true);
  };
}
