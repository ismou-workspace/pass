import { UnlockForm } from '@ismou-workspace/pass-ui';
import {
  AppIcon,
  Button,
  ErrorAlert,
  FormField,
  Input,
  Panel,
  Stack,
  Text,
  TextLink,
} from '@ismou-workspace/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useState } from 'react';
import { browser } from 'wxt/browser';
import { ask } from '../../shared/messaging';
import { useMessages } from '../../translations';
import { extensionPinStore, STATUS_QUERY_KEY } from '../extension-app';

/** A screen of the popup: a white panel in the middle of the canvas, Pass' mark, a heading, what it asks. */
export function PopupScreen({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full items-center justify-center p-4">
      <Panel className="w-full max-w-sm">
        <Stack gap="lg" className="p-6">
          <Stack gap="md" align="start">
            <AppIcon brand="pass" size="lg" />
            <Text strong>{heading}</Text>
          </Stack>
          {children}
        </Stack>
      </Panel>
    </div>
  );
}

/** Signing in: the Ismou's address, then the core's own pages in a window of the browser. */
export function SignInView() {
  const t = useMessages();
  const queryClient = useQueryClient();
  const [address, setAddress] = useState('');
  const signIn = useMutation({
    mutationFn: async (coreUrl: string) => {
      // Firefox grants sites to extensions on demand: asked from this click.
      const origins = ['<all_urls>'];
      if (!(await browser.permissions.contains({ origins }))) {
        await browser.permissions.request({ origins });
      }
      return ask('sign-in', { coreUrl });
    },
    onSuccess: (status) => queryClient.setQueryData(STATUS_QUERY_KEY, status),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (address.trim()) signIn.mutate(address);
  }

  return (
    <PopupScreen heading={t.signIn.heading}>
      <Stack asChild gap="md">
        <form noValidate onSubmit={handleSubmit}>
          <Text muted>{t.signIn.description}</Text>
          <FormField label={t.signIn.address} htmlFor="core-url">
            <Input
              id="core-url"
              type="url"
              placeholder={t.signIn.placeholder}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              autoComplete="url"
              autoFocus
            />
          </FormField>
          <ErrorAlert title={t.signIn.failed} error={signIn.error} />
          <Button type="submit" loading={signIn.isPending}>
            {t.signIn.submit}
          </Button>
        </form>
      </Stack>
    </PopupScreen>
  );
}

/** Signed in, no vault yet: it is made on the web, with its recovery key. */
export function SetupView({ passUrl }: { passUrl: string }) {
  const t = useMessages();
  return (
    <PopupScreen heading={t.setup.heading}>
      <Text muted>{t.setup.description}</Text>
      <Button asChild>
        <a href={passUrl} target="_blank" rel="noreferrer">
          {t.setup.open}
        </a>
      </Button>
    </PopupScreen>
  );
}

/** Locked: the PIN or the master password; a forgotten one is recovered on the web. */
export function UnlockView({ email, passUrl }: { email: string; passUrl: string }) {
  const t = useMessages();
  return (
    <PopupScreen heading={t.unlock.heading}>
      <UnlockForm
        pinStore={extensionPinStore}
        onForgot={() => void browser.tabs.create({ url: passUrl })}
      />
      <Text muted>
        {t.unlock.signedInAs(email)} ·{' '}
        <TextLink external href={passUrl}>
          {t.app.openWeb}
        </TextLink>
      </Text>
    </PopupScreen>
  );
}
