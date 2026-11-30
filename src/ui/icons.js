/** Icons copied from docs/reference-html. All decorative (aria-hidden). */
const svg = (size, stroke, body, extra = '') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

const HAND =
  '<path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V11M16 11V8.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-5.2-3L4 14.5a1.5 1.5 0 0 1 2.5-1.6L7 14"/>';
const MIC = '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"/>';

export const icons = {
  hand: (s = 14, w = 1.8) => svg(s, w, HAND),
  mic: (s = 14, w = 1.8) => svg(s, w, MIC),
  person: (s = 14) => svg(s, 1.8, '<circle cx="12" cy="9" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
  target: (s = 14) => svg(s, 2, '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>'),
  cup: (s = 14) =>
    svg(s, 1.8, '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3v3M11 3v3"/>'),
  plus: (s = 16) => svg(s, 2, '<path d="M12 5v14M5 12h14"/>'),
  pause: (s = 26) => svg(s, 2.2, '<path d="M9 6v12M15 6v12"/>'),
  play: (s = 26) => svg(s, 2.2, '<path d="M8 5.5v13l11-6.5z"/>'),
  hourglass: (s = 16) => svg(s, 1.8, '<path d="M8 4h8M9 4v4a3 3 0 0 0 6 0V4M6 20h12M8 20c0-4 8-4 8-8"/>'),
  waves: (s = 18) => svg(s, 1.8, '<path d="M3 12h2M7 9v6M11 6v12M15 9v6M19 11v2"/>'),
  rain: (s = 18) =>
    svg(s, 1.8, '<path d="M7 15l-1 3M12 15l-1 3M17 15l-1 3M6 13a4 4 0 0 1 1-8 5 5 0 0 1 9.5 1.5A3.5 3.5 0 0 1 17 13z"/>'),
  bulb: (s = 16) =>
    svg(s, 1.6, '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"/>'),
  swipe: (s = 16) => svg(s, 1.6, '<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4"/>'),
  updown: (s = 16) => svg(s, 1.6, '<path d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"/>'),
  bell: (s = 20) => svg(s, 1.6, '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/>'),
};
