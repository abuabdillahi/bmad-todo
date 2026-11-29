import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import type { Todo } from '@todo/contract';
import { renderApp } from '../../test/render.tsx';
import { GENERIC, liveElement, NETWORK, regainFocus, serve, serveLists, settled, UNAVAILABLE, type Answer } from '../../test/todos.tsx';
import { useAnnouncer, useTodosStore } from '../todos/hooks.ts';
import { todosQueryKey } from '../todos/query.ts';
import type { TodosSnapshot } from '../todos/store.ts';
import { STATUS_LIFETIME_MS } from './Announcer.tsx';

const REFRESH = "Couldn't refresh the list. You're seeing what was last loaded.";

const todo: Todo = {
  id: 'a0000000-0000-4000-8000-000000000001',
  description: 'Already here',
  completed: false,
  createdAt: '2026-11-23T10:00:00.000Z',
};

/** AD-4's literal nginx body, as the API answers it, with a charset. */
const unavailableProblem = () =>
  HttpResponse.json(
    {
      type: '/problems/unavailable',
      title: 'Service unavailable',
      status: 503,
      detail: 'The service is unavailable. Try again shortly.',
    },
    { status: 503, headers: { 'Content-Type': 'application/problem+json; charset=utf-8' } },
  );

/** A row's todo text: the span its Completion check's `aria-labelledby` names. */
function todoText(item: HTMLElement): string {
  const check = within(item).getByRole('checkbox');
  return document.getElementById(check.getAttribute('aria-labelledby')!)?.textContent ?? '';
}

const listed: Answer = () => HttpResponse.json([todo]);

async function renderLoaded(...later: Answer[]) {
  const calls = serveLists(listed, ...later);
  const app = renderApp();
  await waitFor(() => expect(within(app.list).getAllByRole('listitem')).toHaveLength(1));
  await settled(app.queryClient);
  return { ...app, calls };
}

/** Records document.activeElement whenever the region's children change, to catch a drop to <body>. */
function watchFocusDuringRemoval() {
  const seen: (Element | null)[] = [];
  const region = liveElement().parentElement!;
  const observer = new MutationObserver(() => seen.push(document.activeElement));
  observer.observe(region, { childList: true, subtree: true });
  return { seen, stop: () => observer.disconnect() };
}

afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

describe('Announcer: refresh failures', () => {
  it('K7 a focus refetch answering a 503 problem keeps the list and announces refresh plus the unavailable reason', async () => {
    const { list, calls, queryClient } = await renderLoaded(unavailableProblem);
    expect(liveElement().textContent).toBe('');

    await regainFocus();
    await waitFor(() => expect(liveElement().textContent).toBe(`${REFRESH} ${UNAVAILABLE}`));
    await settled(queryClient);

    expect(calls.count).toBe(2);
    expect(within(list).getAllByRole('listitem').map(todoText)).toEqual(['Already here']);
    expect(liveElement().getAttribute('aria-live')).toBe('polite');
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeTruthy();
  });

  it.each([
    ['a network failure', () => HttpResponse.error(), NETWORK],
    ['an HTML 502', () => new HttpResponse('<html>Bad gateway</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }), GENERIC],
  ])('K7 %s gives its reason', async (_name, answer, reason) => {
    const { list } = await renderLoaded(answer);

    await regainFocus();
    await waitFor(() => expect(liveElement().textContent).toBe(`${REFRESH} ${reason}`));
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  it('K7 a first-load failure announces nothing', async () => {
    const calls = serveLists(unavailableProblem);
    let snapshot: TodosSnapshot | undefined;
    function Probe() {
      snapshot = useTodosStore();
      return null;
    }
    const { queryClient } = renderApp({ children: <Probe /> });

    await waitFor(() => expect(calls.count).toBe(1));
    await settled(queryClient);
    expect(snapshot).toMatchObject({ loaded: false, lastFetchFailure: 'unavailable' });
    expect(liveElement().textContent).toBe('');
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('K7 an aborted fetch records nothing and announces nothing', async () => {
    let release: () => void = () => {};
    const held: Answer = () => new Promise<Response>((resolve) => (release = () => resolve(unavailableProblem())));
    let snapshot: TodosSnapshot | undefined;
    function Probe() {
      snapshot = useTodosStore();
      return null;
    }
    serveLists(listed, held);
    const app = renderApp({ children: <Probe /> });
    await waitFor(() => expect(within(app.list).getAllByRole('listitem')).toHaveLength(1));
    await settled(app.queryClient);
    const before = snapshot;

    await regainFocus();
    await waitFor(() => expect(app.queryClient.getQueryState(todosQueryKey)?.fetchStatus).toBe('fetching'));
    await act(() => app.queryClient.cancelQueries({ queryKey: todosQueryKey }));
    release();
    await settled(app.queryClient);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(snapshot).toBe(before);
    expect(snapshot).toMatchObject({ loaded: true, lastFetchFailure: null });
    expect(liveElement().textContent).toBe('');
    expect(within(app.list).getAllByRole('listitem')).toHaveLength(1);
  });

  it('K7 the same refresh failure again is not set again', async () => {
    const { calls, queryClient } = await renderLoaded(unavailableProblem);
    await regainFocus();
    await waitFor(() => expect(liveElement().textContent).toBe(`${REFRESH} ${UNAVAILABLE}`));
    await settled(queryClient);

    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(liveElement(), { childList: true, characterData: true, subtree: true });
    await regainFocus();
    await waitFor(() => expect(calls.count).toBe(3));
    await settled(queryClient);
    await new Promise((resolve) => setTimeout(resolve, 20));
    observer.disconnect();

    expect(changes).toEqual([]);
    expect(liveElement().textContent).toBe(`${REFRESH} ${UNAVAILABLE}`);
  });

  it('K7 an undismissed failure is not replaced by a refresh, which is dropped', async () => {
    let announce: ReturnType<typeof useAnnouncer>['announce'] = () => {};
    function Caller() {
      announce = useAnnouncer().announce;
      return null;
    }
    const calls = serveLists(listed, unavailableProblem);
    const app = renderApp({ children: <Caller /> });
    const { queryClient } = app;
    await waitFor(() => expect(within(app.list).getAllByRole('listitem')).toHaveLength(1));
    await settled(queryClient);

    act(() => announce('failure', 'Couldn’t add a thing.'));
    expect(liveElement().textContent).toBe('Couldn’t add a thing.');

    await regainFocus();
    await waitFor(() => expect(calls.count).toBe(2));
    await settled(queryClient);
    expect(liveElement().textContent).toBe('Couldn’t add a thing.');

    // Dropped, not queued: dismissing shows nothing.
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(liveElement().textContent).toBe('');
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('K7 a later successful fetch recovers and keeps the message until dismissed', async () => {
    let snapshot: TodosSnapshot | undefined;
    function Probe() {
      snapshot = useTodosStore();
      return null;
    }
    const calls = serveLists(listed, unavailableProblem, listed);
    const app = renderApp({ children: <Probe /> });
    const { queryClient } = app;
    await waitFor(() => expect(within(app.list).getAllByRole('listitem')).toHaveLength(1));
    await settled(queryClient);

    await regainFocus();
    await waitFor(() => expect(liveElement().textContent).toBe(`${REFRESH} ${UNAVAILABLE}`));
    await settled(queryClient);
    expect(snapshot).toMatchObject({ loaded: true, lastFetchFailure: 'unavailable' });

    await regainFocus();
    await waitFor(() => expect(calls.count).toBe(3));
    await settled(queryClient);
    expect(snapshot).toMatchObject({ loaded: true, lastFetchFailure: null, retryRequested: false });
    expect(liveElement().textContent).toBe(`${REFRESH} ${UNAVAILABLE}`);
  });
});

describe('Announcer: Dismiss', () => {
  async function renderWithRefreshFailure() {
    const app = await renderLoaded(unavailableProblem);
    await regainFocus();
    await waitFor(() => expect(liveElement().textContent).toBe(`${REFRESH} ${UNAVAILABLE}`));
    await settled(app.queryClient);
    return app;
  }

  it('K6 the live element is always mounted, holds only the text, and the icon is hidden', async () => {
    const { queryClient } = await renderLoaded(unavailableProblem);
    expect(liveElement().textContent).toBe('');
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();

    await regainFocus();
    await waitFor(() => expect(liveElement().textContent).toBe(`${REFRESH} ${UNAVAILABLE}`));
    await settled(queryClient);
    const live = liveElement();
    expect(live.children).toHaveLength(0);
    expect(live.closest('[aria-hidden], [hidden], [inert]')).toBeNull();
    const region = live.parentElement!;
    expect(region.parentElement?.tagName).toBe('MAIN');
    expect(region.parentElement?.firstElementChild).toBe(region);
    const hidden = region.querySelectorAll('[aria-hidden="true"]');
    expect([...hidden].map((el) => el.textContent)).toEqual(['!']);
    expect(live.contains(screen.getByRole('button', { name: 'Dismiss' }))).toBe(false);
  });

  it('K6 Dismiss is named "Dismiss", is the first tab stop, and Enter clears it with focus in the add field', async () => {
    const { user, field } = await renderWithRefreshFailure();
    const dismiss = screen.getByRole('button', { name: 'Dismiss' });

    (document.activeElement as HTMLElement | null)?.blur();
    await user.tab();
    expect(document.activeElement).toBe(dismiss);

    const watch = watchFocusDuringRemoval();
    await user.keyboard('{Enter}');
    watch.stop();

    expect(liveElement().textContent).toBe('');
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    expect(document.activeElement).toBe(field);
    expect(watch.seen.length).toBeGreaterThan(0);
    expect(watch.seen).not.toContain(document.body);
  });

  it('K6 Space on Dismiss clears it with focus in the add field', async () => {
    const { user, field } = await renderWithRefreshFailure();
    screen.getByRole('button', { name: 'Dismiss' }).focus();

    await user.keyboard(' ');

    expect(liveElement().textContent).toBe('');
    expect(document.activeElement).toBe(field);
  });

  it('K6 a click on Dismiss clears it with focus in the add field, never on <body>', async () => {
    const { user, field } = await renderWithRefreshFailure();

    const watch = watchFocusDuringRemoval();
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    watch.stop();

    expect(liveElement().textContent).toBe('');
    expect(document.activeElement).toBe(field);
    expect(watch.seen).not.toContain(document.body);
  });

  it('K6 after a touch pointerdown, Dismiss sends focus to the heading without scrolling', async () => {
    const { heading } = await renderWithRefreshFailure();
    const dismiss = screen.getByRole('button', { name: 'Dismiss' });
    const focus = vi.spyOn(heading, 'focus');

    fireEvent.pointerDown(dismiss, { pointerType: 'touch' });
    fireEvent.click(dismiss);

    expect(liveElement().textContent).toBe('');
    expect(document.activeElement).toBe(heading);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('K6 a keyboard press after an earlier touch goes to the add field', async () => {
    const { user, field } = await renderWithRefreshFailure();
    const dismiss = screen.getByRole('button', { name: 'Dismiss' });

    fireEvent.pointerDown(dismiss, { pointerType: 'touch' });
    dismiss.focus();
    await user.keyboard('{Enter}');

    expect(document.activeElement).toBe(field);
  });
});

describe('Announcer: a status clears itself', () => {
  const ADDED = 'Added “Buy milk”.';
  const FAILED = 'Couldn’t add “Buy milk”. Check your connection and try again.';

  const dismissButton = () => screen.queryByRole('button', { name: 'Dismiss' });
  const region = () => liveElement().parentElement!;
  /** The decorative fading copy Dismiss and the timer leave behind. */
  const fadingCopy = () => document.querySelector('[aria-hidden="true"] > span');
  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  /** A loaded app with fake timeouts, and the announcer's `announce` the way the helper calls it. */
  async function renderWithAnnouncer() {
    let announce: ReturnType<typeof useAnnouncer>['announce'] = () => {};
    function Caller() {
      announce = useAnnouncer().announce;
      return null;
    }
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    serveLists(listed);
    const app = renderApp({ children: <Caller /> });
    await waitFor(() => expect(within(app.list).getAllByRole('listitem')).toHaveLength(1));
    await settled(app.queryClient);
    return { ...app, announce: (...args: Parameters<typeof announce>) => act(() => announce(...args)) };
  }

  it('K7 "Added" after a real add fades out after the delay, leaving the live element empty and focus where it was', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
    const server = serve([]);
    server.created.open();
    const app = renderApp();
    await waitFor(() => expect(screen.getByText('No todos yet.')).toBeTruthy());
    await settled(app.queryClient);

    await app.user.click(app.field);
    await app.user.keyboard('Buy milk{Enter}');
    await waitFor(() => expect(liveElement().textContent).toBe(ADDED));
    const watch = watchFocusDuringRemoval();

    advance(STATUS_LIFETIME_MS - 100);
    expect(liveElement().textContent).toBe(ADDED);
    advance(100);
    watch.stop();

    expect(liveElement().textContent).toBe('');
    expect(dismissButton()).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--announcer-block-size')).toBe('0px');
    // Dismiss's fade plays, then the copy goes.
    expect(fadingCopy()?.textContent).toBe(ADDED);
    advance(1000);
    expect(fadingCopy()).toBeNull();
    expect(document.activeElement).toBe(app.field);
    expect(watch.seen).not.toContain(document.body);
  });

  it.each([
    ['failure', FAILED],
    ['refresh', `${REFRESH} ${UNAVAILABLE}`],
  ] as const)('K7 a %s message stays well past the delay', async (kind, text) => {
    const { announce } = await renderWithAnnouncer();
    announce(kind, text);

    advance(STATUS_LIFETIME_MS * 12);

    expect(liveElement().textContent).toBe(text);
    expect(dismissButton()).not.toBeNull();
  });

  it('K7 a new status 3 s into the countdown gets the full delay', async () => {
    const { announce } = await renderWithAnnouncer();
    announce('status', ADDED);
    advance(3000);
    announce('status', 'Deleted “Pay rent”.');

    advance(STATUS_LIFETIME_MS - 100);
    expect(liveElement().textContent).toBe('Deleted “Pay rent”.');
    advance(100);
    expect(liveElement().textContent).toBe('');
    expect(dismissButton()).toBeNull();
  });

  it('K7 a repeat of the same status restarts the countdown', async () => {
    const { announce } = await renderWithAnnouncer();
    announce('status', ADDED);
    advance(3000);
    announce('status', ADDED);
    await waitFor(() => expect(liveElement().textContent).toBe(ADDED));

    advance(STATUS_LIFETIME_MS - 200);
    expect(dismissButton()).not.toBeNull();
    advance(200);
    expect(liveElement().textContent).toBe('');
    expect(dismissButton()).toBeNull();
  });

  it('K7 a failure replacing a status mid-countdown is not cleared', async () => {
    const { announce } = await renderWithAnnouncer();
    announce('status', ADDED);
    advance(3000);
    announce('failure', FAILED);

    advance(STATUS_LIFETIME_MS * 12);

    expect(liveElement().textContent).toBe(FAILED);
    expect(dismissButton()).not.toBeNull();
  });

  it('K7 focus on Dismiss holds the status; on blur the full delay starts again, and focus never drops to <body>', async () => {
    const { announce, user, field } = await renderWithAnnouncer();
    announce('status', ADDED);
    const watch = watchFocusDuringRemoval();

    advance(3000);
    (document.activeElement as HTMLElement | null)?.blur();
    await user.tab();
    expect(document.activeElement).toBe(dismissButton());
    advance(STATUS_LIFETIME_MS * 2);
    expect(liveElement().textContent).toBe(ADDED);
    expect(document.activeElement).toBe(dismissButton());

    await user.tab();
    expect(document.activeElement).toBe(field);
    advance(STATUS_LIFETIME_MS - 100);
    expect(liveElement().textContent).toBe(ADDED);
    advance(100);
    watch.stop();

    expect(liveElement().textContent).toBe('');
    expect(document.activeElement).toBe(field);
    expect(watch.seen).not.toContain(document.body);
  });

  it('K7 a window switch blurring Dismiss while it keeps focus does not restart the countdown', async () => {
    const { announce } = await renderWithAnnouncer();
    announce('status', ADDED);
    const dismiss = dismissButton()!;
    act(() => dismiss.focus());

    fireEvent.focusOut(dismiss, { relatedTarget: null });
    expect(document.activeElement).toBe(dismiss);
    advance(STATUS_LIFETIME_MS * 2);

    expect(liveElement().textContent).toBe(ADDED);
    expect(document.activeElement).toBe(dismiss);
  });

  it('K7 the pointer over the banner holds the status; on leave the full delay starts again', async () => {
    const { announce, user } = await renderWithAnnouncer();
    announce('status', ADDED);

    advance(3000);
    await user.hover(region());
    advance(STATUS_LIFETIME_MS * 2);
    expect(liveElement().textContent).toBe(ADDED);

    await user.unhover(region());
    advance(STATUS_LIFETIME_MS - 100);
    expect(liveElement().textContent).toBe(ADDED);
    advance(100);
    expect(liveElement().textContent).toBe('');
    expect(dismissButton()).toBeNull();
  });

  it('K7 after a mouse click on Dismiss, the next status still clears itself', async () => {
    const { announce, user } = await renderWithAnnouncer();
    announce('status', ADDED);
    await user.click(dismissButton()!);
    expect(liveElement().textContent).toBe('');

    announce('status', 'Deleted “Pay rent”.');
    advance(STATUS_LIFETIME_MS);

    expect(liveElement().textContent).toBe('');
    expect(dismissButton()).toBeNull();
  });
});
