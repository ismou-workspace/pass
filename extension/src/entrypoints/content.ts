import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { watchSubmissions } from '../content/capture';
import { fillForm, targetForm } from '../content/fill';
import { createOverlay } from '../content/overlay';
import { type PageForm, scanForms } from '../content/page-forms';
import { bridgePasskeys } from '../content/passkey-bridge';
import { ask } from '../shared/messaging';
import type { TabMessage } from '../shared/protocol';

/** Fields come and go in pages built by script: scanned again once the page settles. */
const RESCAN_DELAY_MS = 300;

export default defineContentScript({
  matches: ['<all_urls>'],
  allFrames: true,
  runAt: 'document_start',
  main() {
    bridgePasskeys(window);

    const extensionOrigin = new URL(browser.runtime.getURL('/')).origin;
    let forms: PageForm[] = [];
    let menuToken: string | undefined;

    const overlay = createOverlay(document, {
      extensionOrigin,
      openMenu: async (field, form) => {
        const opened = await ask('menu-open', { field, form }).catch(() => null);
        menuToken = opened?.token;
        return opened ? `${browser.runtime.getURL('/menu.html')}#${opened.token}` : undefined;
      },
      closeMenu: () => {
        if (menuToken) void ask('menu-close', { token: menuToken }).catch(() => {});
        menuToken = undefined;
      },
    });

    // The fields' marks show the toolbar's badge: asked once a frame has fields, and again
    // when the background says it changed.
    let markAsked = false;
    const askMark = () => {
      markAsked = true;
      void ask('icon-mark', {})
        .then((next) => overlay.setMark(next))
        .catch(() => {});
    };

    // An empty sign-in field taking the focus opens the suggestions, when some match. A filled
    // one doesn't (its mark at its end still does): checked again once the background answers,
    // as a fill focuses each field before it writes its value.
    const autoOpened = new WeakSet<Element>();
    const autoOpen = (target: Element, once = false) => {
      const field = overlay.fieldOf(target);
      if (field?.form.kind !== 'sign-in') return;
      const input = target as HTMLInputElement;
      if (input.value || (once && autoOpened.has(input))) return;
      void ask('auto-open', { form: field.form.kind })
        .then((open) => {
          if (open && document.activeElement === input && !input.value) {
            autoOpened.add(input);
            void overlay.openMenu(input, false);
          }
        })
        .catch(() => {});
    };
    // A field focused by the page itself (autofocus) was focused before it was scanned.
    const autoOpenFocused = () => {
      const active = document.activeElement;
      if (active && active !== document.body) autoOpen(active, true);
    };

    const scan = () => {
      forms = scanForms(document);
      overlay.update(forms);
      if (!markAsked && forms.some((form) => form.fields.length > 0)) askMark();
      autoOpenFocused();
    };
    // At most one scan per delay: pages that never stop changing still get theirs.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleScan = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = undefined;
        scan();
      }, RESCAN_DELAY_MS);
    };

    const start = () => {
      scan();
      new MutationObserver(scheduleScan).observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['type', 'autocomplete', 'style', 'class', 'hidden', 'disabled'],
      });
      watchSubmissions(
        document,
        () => forms,
        (submission) => void ask('captured', { submission }).catch(() => {}),
      );
      document.addEventListener('focusin', (event) => autoOpen(event.target as Element), true);
      // A field focused before the page was scanned (autofocus) gets its suggestions too.
      autoOpenFocused();
      // The top frame shows what a submission on the page before left to ask.
      if (window.top === window) {
        void ask('pending-notification', {})
          .then((pending) => {
            if (pending)
              overlay.showNotification(
                `${browser.runtime.getURL('/notification.html')}#${pending.token}`,
              );
          })
          .catch(() => {});
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
      start();
    }

    browser.runtime.onMessage.addListener((message: unknown) => {
      const told = message as TabMessage;
      if (told.type === 'fill') {
        forms = scanForms(document);
        const form = targetForm(forms, told.values, document.activeElement);
        if (form) fillForm(form, told.values, told.sites, window.location.href);
        overlay.closeMenu();
      } else if (told.type === 'show-notification') {
        overlay.showNotification(`${browser.runtime.getURL('/notification.html')}#${told.token}`);
      } else if (told.type === 'close-menu') {
        overlay.closeMenu();
      } else if (told.type === 'icon-mark-changed') {
        if (markAsked) askMark();
      }
      return false;
    });
  },
});
