/**
 * Menu map (report 4.3, fig 4.2): five titles, 4–7 items each, two submenus.
 * Items name a command on the bus; label and key come from the command
 * registry unless overridden here. Whether an item is greyed out comes from
 * the command's enabled() rule, so menus and shortcuts never disagree.
 *
 * Item fields:
 *   command  string | (state) => string
 *   args     object passed to dispatch
 *   label    string | (state) => string   (optional override)
 *   key      string | (state) => string   (optional override)
 *   radio    (state) => boolean            radio item, true when selected
 *   check    (state) => boolean            check item, true when on
 *   submenu  item[]                        opens to the right
 *   sep      true                          separator line
 */

const plan = (s) => s.session ?? s.draft;
const SEP = { sep: true };

export const MENUS = [
  {
    title: 'Session',
    items: [
      { command: 'togglePause', label: (s) => (s.timer.paused ? 'Resume' : 'Pause') },
      { command: 'addFiveMinutes' },
      {
        command: (s) => (s.timer.phase === 'break' ? 'switchToFocus' : 'switchToBreak'),
        label: (s) => (s.timer.phase === 'break' ? 'Switch to focus' : 'Switch to break'),
        key: (s) => (s.timer.phase === 'break' ? 'F' : 'B'),
      },
      { command: 'skipBreak' },
      SEP,
      {
        label: 'Sprint length',
        submenu: [
          { command: 'setSprintLength', args: { minutes: 25 }, label: '25 minutes', radio: (s) => plan(s)?.sprintMin === 25 },
          { command: 'setSprintLength', args: { minutes: 50 }, label: '50 minutes', radio: (s) => plan(s)?.sprintMin === 50 },
          SEP,
          {
            command: 'setSprintLength',
            args: { custom: true },
            label: (s) => {
              const m = plan(s)?.sprintMin;
              return m && m !== 25 && m !== 50 ? `Custom (${m} min)…` : 'Custom…';
            },
          },
        ],
      },
      { command: 'startNewSession' },
      SEP,
      { command: 'endSession' },
    ],
  },
  {
    title: 'Sound',
    items: [
      { command: 'selectSound', args: { id: 'brown' }, label: 'Brown noise', key: '1', radio: (s) => s.sound.id === 'brown' },
      { command: 'selectSound', args: { id: 'rain' }, label: 'Rainfall', key: '2', radio: (s) => s.sound.id === 'rain' },
      { command: 'selectSound', args: { id: 'pink' }, label: 'Pink noise', key: '3', radio: (s) => s.sound.id === 'pink' },
      { command: 'selectSound', args: { id: 'binaural' }, label: 'Binaural beats', key: '4', radio: (s) => s.sound.id === 'binaural' },
      SEP,
      { command: 'volumeUp' },
      { command: 'volumeDown' },
      { command: 'mute', label: (s) => (s.sound.muted ? 'Unmute' : 'Mute') },
    ],
  },
  {
    title: 'Thoughts',
    items: [
      { command: 'parkThought' },
      { command: 'showThoughts' },
      SEP,
      { command: 'copyAll' },
      { command: 'clearDone' },
    ],
  },
  {
    title: 'View',
    items: [
      { command: 'toggleCompact' },
      { command: 'toggleFullscreen', label: (s) => (s.view.fullscreen ? 'Exit full screen' : 'Full screen') },
      SEP,
      { command: 'toggleHints', check: (s) => s.view.hints },
      { command: 'toggleGlow', check: (s) => s.view.glow },
      {
        label: 'Presence',
        submenu: [
          { command: 'setPresence', args: { value: 60 }, label: 'Pause after 60 s', radio: (s) => s.view.presence === 60 },
          { command: 'setPresence', args: { value: 120 }, label: 'Pause after 2 min', radio: (s) => s.view.presence === 120 },
          { command: 'setPresence', args: { value: 'off' }, label: 'Off', radio: (s) => s.view.presence === 'off' },
        ],
      },
    ],
  },
  {
    title: 'Help',
    items: [
      { command: 'gestureGuide' },
      { command: 'voiceCommands' },
      { command: 'cameraTips' },
      SEP,
      { command: 'replayTutorial' },
    ],
  },
];

const val = (v, state) => (typeof v === 'function' ? v(state) : v);

/**
 * Resolve an item against the current state and the command registry.
 * Returns { label, key, command, args, enabled, kind, checked, submenu, sep }.
 */
export function resolveItem(item, state, bus) {
  if (item.sep) return { sep: true };
  if (item.submenu) {
    return {
      kind: 'submenu',
      label: val(item.label, state),
      enabled: true,
      submenu: item.submenu.map((sub) => resolveItem(sub, state, bus)),
    };
  }
  const command = val(item.command, state);
  const def = bus.get(command);
  return {
    kind: item.radio ? 'radio' : item.check ? 'check' : 'item',
    command,
    args: item.args ?? {},
    label: val(item.label, state) ?? def?.label ?? command,
    key: val(item.key, state) ?? def?.key ?? '',
    enabled: Boolean(def) && bus.isEnabled(command, state),
    checked: item.radio ? Boolean(item.radio(state)) : item.check ? Boolean(item.check(state)) : undefined,
  };
}

export function resolveMenu(index, state, bus) {
  const menu = MENUS[index];
  const items = menu.items.map((item) => resolveItem(item, state, bus));
  const marks = items.some((i) => i.kind === 'radio' || i.kind === 'check');
  return { title: menu.title, items, marks };
}
