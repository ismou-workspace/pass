import { appFaviconSvg } from '@ismou-workspace/ui/brand';
import type { FieldKind, FormKind, FrameMessage } from '../shared/protocol';
import type { FillableElement, PageForm } from './page-forms';

/*
 * What Pass draws in a page: its mark at the end of the fields it fills, the suggestions under a
 * field, the notification at the top right. All in a closed shadow root (the page's styles don't
 * reach it, its scripts can't walk into it); the suggestions and the notification are frames of
 * the extension, whose content the page can't read at all.
 */

const ICON_SIZE = 20;
const ICON_INSET = 6;
const MENU_WIDTH = 320;
const NOTIFICATION_WIDTH = 360;
/** Fields narrower than this get no icon: it would cover what is typed. */
const MIN_FIELD_WIDTH = 80;
const Z_TOP = '2147483647';

/** The kinds of fields showing Pass' mark. */
const ICON_KINDS = new Set<FieldKind>([
  'username',
  'email',
  'password',
  'new-password',
  'otp',
  'cc-number',
  'cc-name',
  'given-name',
  'name',
  'address-line1',
]);

/** Pass' mark, the design system's, as an element of this document (parsed, never written as HTML). */
function markElement(document: Document): Node {
  const svg = new DOMParser().parseFromString(
    appFaviconSvg('pass'),
    'image/svg+xml',
  ).documentElement;
  svg.setAttribute('width', String(ICON_SIZE));
  svg.setAttribute('height', String(ICON_SIZE));
  svg.setAttribute('aria-hidden', 'true');
  return document.importNode(svg, true);
}

const STYLE = `
  :host { all: initial; }
  .icon {
    position: fixed; z-index: ${Z_TOP}; width: ${ICON_SIZE}px; height: ${ICON_SIZE}px;
    padding: 0; margin: 0; border: 0; background: none; cursor: pointer; border-radius: 6px;
    opacity: 0.92; transition: opacity 120ms, transform 120ms; line-height: 0;
  }
  .icon:hover { opacity: 1; transform: scale(1.06); }
  .icon:focus-visible { outline: 2px solid #0f919c; outline-offset: 2px; }
  iframe {
    position: fixed; z-index: ${Z_TOP}; border: 0; background: transparent; color-scheme: light;
    border-radius: 22px; box-shadow: 0 12px 32px rgb(0 0 0 / 0.18), 0 2px 6px rgb(0 0 0 / 0.08);
  }
`;

export interface OverlayCallbacks {
  /** A field's icon was clicked (or a field asked to open): the menu's address. */
  openMenu: (field: FieldKind, form: FormKind) => Promise<string | undefined>;
  closeMenu: () => void;
  /** Where the extension's frames come from: their messages are checked against it. */
  extensionOrigin: string;
}

export function createOverlay(document: Document, callbacks: OverlayCallbacks) {
  const host = document.createElement('ismou-pass');
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = STYLE;
  shadow.append(style);

  const icons = new Map<
    FillableElement,
    { button: HTMLButtonElement; form: PageForm; kind: FieldKind }
  >();
  let menu: { frame: HTMLIFrameElement; field: FillableElement } | undefined;
  let notification: HTMLIFrameElement | undefined;
  let scheduled = false;

  function attach() {
    if (!host.isConnected) document.documentElement.append(host);
  }

  function place() {
    scheduled = false;
    const view = document.defaultView;
    const height = view?.innerHeight ?? 0;
    for (const [field, { button }] of icons) {
      const rect = field.getBoundingClientRect();
      const hidden =
        !field.isConnected ||
        rect.width < MIN_FIELD_WIDTH ||
        rect.height < ICON_SIZE - 4 ||
        rect.bottom < 0 ||
        rect.top > height;
      button.style.display = hidden ? 'none' : 'block';
      if (hidden) continue;
      button.style.left = `${rect.right - ICON_SIZE - ICON_INSET}px`;
      button.style.top = `${rect.top + (rect.height - ICON_SIZE) / 2}px`;
    }
    if (menu) {
      const rect = menu.field.getBoundingClientRect();
      const frameHeight = Number.parseFloat(menu.frame.style.height) || 0;
      const below = rect.bottom + 6;
      const top =
        below + frameHeight > height && rect.top > frameHeight + 6
          ? rect.top - frameHeight - 6
          : below;
      const width = Math.min(MENU_WIDTH, (view?.innerWidth ?? MENU_WIDTH) - 16);
      menu.frame.style.top = `${top}px`;
      menu.frame.style.left = `${Math.max(8, Math.min(rect.left, (view?.innerWidth ?? 0) - width - 8))}px`;
      menu.frame.style.width = `${width}px`;
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(place);
  }

  function closeMenu() {
    if (!menu) return;
    menu.frame.remove();
    menu = undefined;
    callbacks.closeMenu();
  }

  /** The field whose menu is being opened (its address asked of the background). */
  let opening: FillableElement | undefined;

  /**
   * Opens a field's menu; `toggle` (its icon clicked) closes it when it is open. Focusing a field
   * and clicking its icon both ask: the second waits for nothing, one menu opens.
   */
  async function openMenu(field: FillableElement, toggle = true) {
    const icon = icons.get(field);
    if (!icon || opening === field) return;
    if (menu?.field === field) {
      if (toggle) closeMenu();
      return;
    }
    closeMenu();
    opening = field;
    const src = await callbacks.openMenu(icon.kind, icon.form.kind).finally(() => {
      opening = undefined;
    });
    if (!src || menu) return;
    attach();
    const frame = document.createElement('iframe');
    frame.src = src;
    frame.title = 'Ismou Pass';
    frame.style.height = '0px';
    frame.setAttribute('allow', 'clipboard-write');
    shadow.append(frame);
    menu = { frame, field };
    place();
  }

  function showNotification(src: string) {
    attach();
    notification?.remove();
    const frame = document.createElement('iframe');
    frame.src = src;
    frame.title = 'Ismou Pass';
    frame.style.top = '12px';
    frame.style.right = '12px';
    frame.style.width = `${NOTIFICATION_WIDTH}px`;
    frame.style.maxWidth = 'calc(100vw - 24px)';
    frame.style.height = '0px';
    shadow.append(frame);
    notification = frame;
  }

  function onMessage(event: MessageEvent) {
    if (event.origin !== callbacks.extensionOrigin) return;
    const data = event.data as FrameMessage | undefined;
    if (data?.source !== 'ismou-pass-frame') return;
    const frame =
      menu?.frame.contentWindow === event.source
        ? menu.frame
        : notification?.contentWindow === event.source
          ? notification
          : undefined;
    if (!frame) return;
    if (data.type === 'resize') {
      frame.style.height = `${Math.ceil(data.height)}px`;
      place();
    } else if (frame === notification) {
      notification.remove();
      notification = undefined;
    } else {
      closeMenu();
    }
  }

  function onPointerDown(event: PointerEvent) {
    if (!menu) return;
    // Clicks inside the shadow root are retargeted to the host.
    if (event.target === host || event.target === menu.field) return;
    closeMenu();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') closeMenu();
  }

  document.addEventListener('scroll', schedule, { capture: true, passive: true });
  document.defaultView?.addEventListener('resize', schedule, { passive: true });
  document.defaultView?.addEventListener('message', onMessage);
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  // Layouts move without scrolling (a banner, an animation): placed again now and then.
  const timer = setInterval(schedule, 500);

  return {
    /** Shows the icon on the fields of these forms, and only on them. */
    update(forms: PageForm[]) {
      const wanted = new Map<FillableElement, { form: PageForm; kind: FieldKind }>();
      for (const form of forms) {
        for (const field of form.fields) {
          if (ICON_KINDS.has(field.kind) && field.element instanceof HTMLInputElement) {
            wanted.set(field.element, { form, kind: field.kind });
          }
        }
      }
      for (const [field, icon] of icons) {
        if (!wanted.has(field)) {
          icon.button.remove();
          icons.delete(field);
        }
      }
      for (const [field, { form, kind }] of wanted) {
        const existing = icons.get(field);
        if (existing) {
          existing.form = form;
          existing.kind = kind;
          continue;
        }
        attach();
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'icon';
        button.title = 'Ismou Pass';
        button.setAttribute('aria-label', 'Ismou Pass');
        button.append(markElement(document));
        button.addEventListener('mousedown', (event) => event.preventDefault());
        button.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          field.focus();
          void openMenu(field);
        });
        shadow.append(button);
        icons.set(field, { button, form, kind });
      }
      schedule();
    },
    openMenu,
    closeMenu,
    showNotification,
    /** The form holding a field, with what it is for. */
    fieldOf(element: Element | null) {
      return element ? icons.get(element as FillableElement) : undefined;
    },
    destroy() {
      clearInterval(timer);
      document.removeEventListener('scroll', schedule, true);
      document.defaultView?.removeEventListener('resize', schedule);
      document.defaultView?.removeEventListener('message', onMessage);
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      host.remove();
    },
  };
}

export type Overlay = ReturnType<typeof createOverlay>;
