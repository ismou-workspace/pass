import { useVaultKeyRecord } from '@ismou-workspace/pass-contracts/client';
import { UnlockForm } from '@ismou-workspace/pass-ui';
import { AppIcon, Button, Counter, Field } from '@ismou-workspace/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useState } from 'react';
import { browser } from 'wxt/browser';
import { ask } from '../../shared/messaging';
import { useMessages } from '../../translations';
import { extensionPinStore, STATUS_QUERY_KEY } from '../extension-app';

/** A closed door of the popup: Pass' mark, a title, one sentence, what it asks. */
export function PopupDoor({
  title,
  text,
  children,
}: {
  title: string;
  text?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main data-tint="lilac" className="light-page h-145 w-95 overflow-y-auto">
      <div className="grid min-h-full content-center justify-items-center gap-4 px-6 py-8 text-center">
        <AppIcon app="pass" size={72} />
        <h1 className="text-balance text-title">{title}</h1>
        {text && <p>{text}</p>}
        {children && <div className="grid w-full gap-3 text-left">{children}</div>}
      </div>
    </main>
  );
}

const ORIGINS = { origins: ['<all_urls>'] };

/** Whether the browser lets Pass on the sites (Firefox asks for it apart). */
export function useSitesAllowed() {
  return useQuery({
    queryKey: ['sites-allowed'],
    queryFn: () => browser.permissions.contains(ORIGINS),
  });
}

/** Asked from a click, as the browser requires. */
function useAllowSites() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => browser.permissions.request(ORIGINS),
    onSuccess: (granted) => queryClient.setQueryData(['sites-allowed'], granted),
  });
}

export function PermissionView({ onAllowed }: { onAllowed?: () => void }) {
  const t = useMessages().permission;
  const allow = useAllowSites();
  return (
    <PopupDoor title={t.title} text={t.text}>
      <Button
        variant="ink"
        size="large"
        wide
        busy={allow.isPending}
        onClick={() =>
          allow.mutate(undefined, { onSuccess: (granted) => granted && onAllowed?.() })
        }
      >
        {t.submit}
      </Button>
    </PopupDoor>
  );
}

/** A sign-in the person closed is no error. */
const CANCELLED = /did not approve|closed|cancel/i;

function useSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (coreUrl: string) => ask('sign-in', { coreUrl }),
    onSuccess: (status) => queryClient.setQueryData(STATUS_QUERY_KEY, status),
  });
}

/** Signing in: the Ismou's address, then the core's own pages in a window of the browser. */
export function SignInView() {
  const t = useMessages().signIn;
  const [address, setAddress] = useState('');
  const [asking, setAsking] = useState(false);
  const sites = useSitesAllowed();
  const signIn = useSignIn();
  const failed = signIn.error && !CANCELLED.test(signIn.error.message);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!address.trim()) return;
    // The Ismou is reached from here: the sites are asked for first.
    if (sites.data === false) setAsking(true);
    else signIn.mutate(address);
  }

  if (asking) {
    return (
      <PermissionView
        onAllowed={() => {
          setAsking(false);
          signIn.mutate(address);
        }}
      />
    );
  }
  return (
    <PopupDoor title={t.title} text={t.text}>
      <form noValidate onSubmit={submit} className="grid gap-3">
        <Field
          label={t.address}
          type="url"
          inputMode="url"
          autoComplete="url"
          autoFocus
          placeholder={t.placeholder}
          value={address}
          error={failed ? t.badAddress : undefined}
          onChange={(event) => {
            setAddress(event.target.value);
            signIn.reset();
          }}
        />
        <Button type="submit" variant="ink" size="large" wide busy={signIn.isPending}>
          {failed ? t.retry : t.submit}
        </Button>
      </form>
    </PopupDoor>
  );
}

/** The core ended the grant: signing in again at the same Ismou. */
export function SessionOverView({ coreUrl }: { coreUrl: string }) {
  const t = useMessages().sessionOver;
  const signIn = useSignIn();
  return (
    <PopupDoor title={t.title} text={t.text}>
      <Button
        variant="ink"
        size="large"
        wide
        busy={signIn.isPending}
        onClick={() => signIn.mutate(coreUrl)}
      >
        {t.submit}
      </Button>
    </PopupDoor>
  );
}

function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => ask('sign-out', {}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: STATUS_QUERY_KEY }),
  });
}

/** Signed in, no vault yet: it is made on the web, with its recovery key. */
export function SetupView({ email, passUrl }: { email: string; passUrl: string }) {
  const t = useMessages().setup;
  const record = useVaultKeyRecord();
  const signOut = useSignOut();
  const [looked, setLooked] = useState(false);
  const create = () => void browser.tabs.create({ url: passUrl });

  if (looked) {
    return (
      <PopupDoor title={t.stillTitle} text={t.stillText(email)}>
        <Button variant="ink" size="large" wide onClick={create}>
          {t.create}
        </Button>
        <Button size="large" wide busy={signOut.isPending} onClick={() => signOut.mutate()}>
          {t.other}
        </Button>
      </PopupDoor>
    );
  }
  return (
    <PopupDoor title={t.title} text={t.text}>
      <ol className="grid gap-3">
        {[
          [t.stepPassword, t.stepPasswordText],
          [t.stepRecovery, t.stepRecoveryText],
          [t.stepReturn, t.stepReturnText],
        ].map(([step, text], index) => (
          <li key={step} className="flex items-start gap-3">
            <Counter value={index + 1} />
            <span className="grid min-w-0 gap-0.5">
              <b className="font-medium">{step}</b>
              <small className="text-grey text-small">{text}</small>
            </span>
          </li>
        ))}
      </ol>
      <Button variant="ink" size="large" wide onClick={create}>
        {t.create}
      </Button>
      <Button
        variant="bare"
        wide
        busy={record.isFetching}
        onClick={() => void record.refetch().then(() => setLooked(true))}
      >
        {t.done}
      </Button>
    </PopupDoor>
  );
}

/** Locked: the PIN or the master password; a forgotten one is recovered on the web. */
export function UnlockView({ email, passUrl }: { email: string; passUrl: string }) {
  const t = useMessages().locked;
  return (
    <PopupDoor title={t.title} text={t.signedInAs(email)}>
      <UnlockForm
        pinStore={extensionPinStore}
        pinPrompt={t.pin}
        forgot={{ label: t.forgot, onAct: () => void browser.tabs.create({ url: passUrl }) }}
      />
    </PopupDoor>
  );
}
