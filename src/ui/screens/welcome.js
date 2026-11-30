/**
 * Welcome & Permissions (report 4.5, fig 4.4, F1-Welcome.html). Step 1 of
 * the 3-step setup. Camera and microphone are requested separately, each
 * with its reason. The highlighted link skips gestures entirely.
 */
import { h, setText, setChildren } from '../dom.js';

const CAMERA_ICON =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h4l2-2h6l2 2h4v12H3z"/><circle cx="12" cy="13" r="3"/></svg>';
const MIC_ICON =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const CHECK =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';

export function mountWelcomeScreen(root, { store, bus }) {
  const send = (name, args = {}) => bus.dispatch(name, args, { source: 'pointer' });

  const camera = permissionRow({
    icon: CAMERA_ICON,
    title: 'Camera',
    reason: 'Reads hand gestures. Video stays on this device.',
    onAllow: () => send('toggleCamera'),
  });
  const mic = permissionRow({
    icon: MIC_ICON,
    title: 'Microphone',
    reason: 'Listens only for “Sudden thought…” and timer commands.',
    onAllow: () => send('toggleMic'),
  });

  const learn = h('button', { type: 'button', class: 'btn-primary welcome__learn' }, 'Learn the 3 gestures · 1 min');
  learn.addEventListener('click', () => send('replayTutorial'));
  const skip = h('button', { type: 'button', class: 'linklike welcome__skip' }, 'Skip, I’ll use keyboard and touch');
  skip.addEventListener('click', () => send('skipSetup'));

  const screen = h('div', { class: 'welcome-screen' },
    h('div', { class: 'welcome' },
      h('div', { class: 'welcome__brand' }, h('span', { class: 'welcome__dot', 'aria-hidden': 'true' }), 'FlowStateMK'),
      h('div', { class: 'welcome__progress' },
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '1', 'aria-valuemax': '3', 'aria-valuenow': '1', 'aria-label': 'Setup step 1 of 3' },
          h('span', { class: 'progress__seg is-on' }), h('span', { class: 'progress__seg' }), h('span', { class: 'progress__seg' })),
        h('div', { class: 'welcome__step' }, 'Setup · step 1 of 3 · Permissions'),
      ),
      h('div', {},
        h('h1', { class: 'welcome__title' }, 'Stay in flow,', h('br'), 'hands-free.'),
        h('p', { class: 'welcome__lead' }, 'Control your focus timer with simple hand gestures and park stray thoughts with your voice, without leaving your work.'),
      ),
      h('div', { class: 'welcome__perms' }, camera.el, mic.el),
      h('div', { class: 'welcome__actions' }, learn, skip),
    ),
  );
  root.replaceChildren(screen);

  function render(state) {
    camera.set(state.devices.camera, 'camera');
    mic.set(state.devices.mic, 'microphone');
  }
  render(store.getState());
  return store.subscribe((s) => s.devices, () => render(store.getState()));
}

function permissionRow({ icon, title, reason, onAllow }) {
  const status = h('div', { class: 'perm__status', 'aria-live': 'polite' });
  const note = h('div', { class: 'perm__note' });
  const el = h('div', { class: 'perm' },
    h('div', { class: 'perm__icon' }, icon),
    h('div', { class: 'perm__text' }, h('div', { class: 'perm__title' }, title), h('div', { class: 'perm__reason' }, reason), note),
    status,
  );
  return {
    el,
    set(value, device) {
      setText(note, '');
      if (value === 'on') {
        setChildren(status, h('span', { class: 'perm__ok' }, CHECK, 'Allowed'));
        return;
      }
      if (value === 'starting') {
        setChildren(status, h('span', { class: 'perm__wait' }, 'Starting…'));
        return;
      }
      if (value === 'unsupported') {
        setChildren(status, h('span', { class: 'perm__wait' }, 'Not available'));
        setText(note, `This browser has no ${device} access. Keyboard and pointer work fully.`);
        return;
      }
      const btn = h('button', { type: 'button', class: 'perm__allow' }, value === 'denied' || value === 'error' ? 'Try again' : 'Allow');
      btn.addEventListener('click', onAllow);
      setChildren(status, btn);
      if (value === 'denied') setText(note, `Blocked. Allow the ${device} in the address bar’s site settings, or skip it.`);
      if (value === 'error') setText(note, `The ${device} did not start. Another app may be using it.`);
    },
  };
}
