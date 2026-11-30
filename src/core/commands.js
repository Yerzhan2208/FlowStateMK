/**
 * The command bus. Every input route (key, menu item, button, gesture,
 * voice phrase) calls dispatch() with the same command name. The UI reacts
 * only to state changes, never to where a command came from.
 *
 * A command definition:
 *   {
 *     name:    'togglePause',
 *     label:   'Pause / Resume',          // menu text
 *     key:     'Space',                   // shortcut shown in menus and captions
 *     enabled: (state) => boolean,        // greys out menu items, blocks the key
 *     run:     (state, args, ctx) => partial state | void   // ctx: { now, dispatch, getState }
 *   }
 *
 * meta.source ('key' | 'pointer' | 'menu' | 'gesture' | 'voice' | 'auto')
 * is passed to observers only (the session log uses it for the Summary).
 * run() does not receive it, so a command behaves the same on every route.
 */

export const SOURCES = Object.freeze(['key', 'pointer', 'menu', 'gesture', 'voice', 'auto']);

export function createCommandBus(store, { now = () => Date.now(), effects = {} } = {}) {
  const commands = new Map();
  const observers = new Set();

  function register(def) {
    if (!def || typeof def.name !== 'string') throw new Error('Command needs a name');
    if (typeof def.run !== 'function') throw new Error(`Command "${def.name}" needs run()`);
    if (commands.has(def.name)) throw new Error(`Command "${def.name}" is already registered`);
    commands.set(def.name, { enabled: () => true, ...def });
    return () => commands.delete(def.name);
  }

  function get(name) {
    return commands.get(name);
  }

  function list() {
    return [...commands.values()];
  }

  function isEnabled(name, state = store.getState()) {
    const cmd = commands.get(name);
    return Boolean(cmd && cmd.enabled(state));
  }

  /**
   * Runs a command. Returns true if it ran, false if it is unknown or
   * disabled in the current state.
   */
  function dispatch(name, args = {}, meta = {}) {
    const cmd = commands.get(name);
    if (!cmd) {
      console.warn(`[commands] unknown command "${name}"`);
      return false;
    }
    const state = store.getState();
    if (!cmd.enabled(state)) return false;

    const source = meta.source ?? 'pointer';
    const partial = cmd.run(state, args, { dispatch, getState: store.getState, now, effects });
    if (partial) store.setState(partial);

    const event = { name, args, source, at: now() };
    for (const observer of [...observers]) observer(event, store.getState());
    return true;
  }

  /** Observe every dispatched command (used by the session log). */
  function onDispatch(observer) {
    observers.add(observer);
    return () => observers.delete(observer);
  }

  return { register, get, list, isEnabled, dispatch, onDispatch };
}
