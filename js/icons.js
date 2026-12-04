// Fridge Raid line icons — drawn for this app. 24×24, rounded strokes, coloured by the surrounding text.

const P = {
  basket: '<path d="M3 10h18l-2 8.4A2 2 0 0 1 17 20H7a2 2 0 0 1-2-1.6z"/><path d="M8 10l3-6M16 10l-3-6M9 14v3M12 14v3M15 14v3"/>',
  pot: '<path d="M4 10h16v5.5A4.5 4.5 0 0 1 15.5 20h-7A4.5 4.5 0 0 1 4 15.5z"/><path d="M2 10h2M20 10h2M9.5 6.5c0-1.4 1-1.6 1-3.2M13.5 6.5c0-1.4 1-1.6 1-3.2"/>',
  book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6M9 10h4"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1" class="fill"/><circle cx="15" cy="9" r="1.1" class="fill"/><circle cx="12" cy="12" r="1.1" class="fill"/><circle cx="9" cy="15" r="1.1" class="fill"/><circle cx="15" cy="15" r="1.1" class="fill"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.4-4.4"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  serves: '<path d="M7 3v7M5 3v5a2 2 0 0 0 4 0V3M7 10v11M17 21V3c-2.2 1.6-3 4.5-3 8h3"/>',
  flame: '<path d="M12 3c.8 3.4 5 4.8 5 9.6A5 5 0 0 1 7 13c0-2.4 1.5-3.6 2-5.6.9.9 1.6 1.8 1.8 3C12 8.6 12.4 6 12 3z"/>',
  chilli: '<path d="M16 7c-3.5-.5-5.6 2.6-6.6 6.2C8.6 16 6.5 18.8 3.5 19.8c5.4 1.6 11.6-1 13.6-6 1-2.6.6-5.2-1.1-6.8z"/><path d="M16 7c.4-1.6 1.6-2.6 3.5-3"/>',
  leaf: '<path d="M5 19C5 10.5 10.5 5 20 4.5 19.6 14 14 19.4 5.5 19.5"/><path d="M5 19l7.5-7.5"/>',
  back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  next: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V10M10 3h4M17.6 7.4L19 6"/>',
  play: '<path d="M8.5 5.5l10 6.5-10 6.5z"/>',
  pause: '<path d="M9 5.5v13M15 5.5v13"/>',
  bolt: '<path d="M13 3L5.5 13H11l-1 8L18.5 11H13z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  cake: '<path d="M4 20h16v-6.5A2.5 2.5 0 0 0 17.5 11h-11A2.5 2.5 0 0 0 4 13.5z"/><path d="M4 15.5c2 1.4 4 1.4 6 0s4-1.4 6 0 2.8 1 4 0M12 11V8M12 5.6c.9 0 1.1-1.1 0-2.6-1.1 1.5-.9 2.6 0 2.6z"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5L12 6l2.5-1.5M9.5 19.5L12 18l2.5 1.5"/>',
  cart: '<path d="M3 4h2.2l2.3 10.5h10.2L20 7.5H6.4"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  chef: '<path d="M7.5 17.5h9V21h-9z"/><path d="M7.5 17.5v-4.2A3.8 3.8 0 0 1 8 5.8a4.4 4.4 0 0 1 8 0 3.8 3.8 0 0 1 .5 7.5v4.2"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.8 3 2.8 14 0 17M12 3.5c-2.8 3-2.8 14 0 17"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.8" cy="6.5" r="1" class="fill"/><circle cx="4.8" cy="12" r="1" class="fill"/><circle cx="4.8" cy="17.5" r="1" class="fill"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18h2"/>',
  bookmark: '<path d="M6.5 3h11v18L12 17l-5.5 4z"/>',
  swap: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  jar: '<path d="M8 3h8v3H8z"/><path d="M7 6h10a1 1 0 0 1 1 1v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7a1 1 0 0 1 1-1zM6 11h12"/>',
  egg: '<path d="M12 3c3.4 0 6 5.2 6 9.5a6 6 0 0 1-12 0C6 8.2 8.6 3 12 3z"/>',
  carrot: '<path d="M14.5 9.5L4.2 19.8c-.8-.6-1-1.8-.4-2.7l7.4-10a2.6 2.6 0 0 1 3.3 2.4z"/><path d="M14.5 9.5c1-1.8 3-2.8 5.5-2.6M14.5 9.5c1.8.1 3 1.2 3 3.2M14 7c-.5-1.6-.4-3 .5-4.5"/>',
  fish: '<path d="M3 12c3.2-5 10-6 14 0-4 6-10.8 5-14 0z"/><path d="M17 12l4-3.8v7.6z"/><circle cx="8" cy="11.2" r=".9" class="fill"/>',
  meat: '<path d="M14.5 3.5a6 6 0 0 1 6 6c0 4-4 6.4-8 5.4L9 18.4a2.2 2.2 0 1 1-3.2-3.1l3.4-3.5c-1-4.2 1.3-8.3 5.3-8.3z"/>',
  bread: '<path d="M4.5 11A3.8 3.8 0 0 1 6.5 4h11a3.8 3.8 0 0 1 2 7v8a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z"/>',
  grain: '<path d="M12 21V8"/><path d="M12 8c-2-.8-3-2.8-3-5 2 .8 3 2.8 3 5zM12 8c2-.8 3-2.8 3-5-2 .8-3 2.8-3 5zM12 13c-2.2-.8-3.8-2.2-4-4.6 2.2.6 3.8 2 4 4.6zM12 13c2.2-.8 3.8-2.2 4-4.6-2.2.6-3.8 2-4 4.6zM12 18c-2.2-.8-3.8-2.2-4-4.6 2.2.6 3.8 2 4 4.6zM12 18c2.2-.8 3.8-2.2 4-4.6-2.2.6-3.8 2-4 4.6z"/>',
  can: '<ellipse cx="12" cy="5.5" rx="6" ry="2"/><path d="M6 5.5v13c0 1.1 2.7 2 6 2s6-.9 6-2v-13M6 10.5c0 1.1 2.7 2 6 2s6-.9 6-2"/>',
  bottle: '<path d="M10 2.5h4v3.5l2 3v12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9l2-3zM8 13.5h8"/>',
  shaker: '<path d="M8 9h8l1.2 12H6.8z"/><path d="M8 9a4 4 0 0 1 8 0"/><circle cx="10.8" cy="6" r=".7" class="fill"/><circle cx="13.2" cy="6" r=".7" class="fill"/>',
  whisk: '<path d="M12 14v7.5"/><path d="M12 14c-4.2-2-4.2-11 0-11s4.2 9 0 11zM12 14c-1.6-2.2-1.6-8.8 0-11M12 14c1.6-2.2 1.6-8.8 0-11"/>',
  nut: '<path d="M5 10h14a7 7 0 0 1-14 0z"/><path d="M5 10c0-3.2 3-5.5 7-5.5s7 2.3 7 5.5M12 4.5V2.5"/>',
  cup: '<path d="M5 8.5h12v5.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M17 10.5h1.4a2.5 2.5 0 0 1 0 5H17M8 3.5v2M11 3.5v2M14 3.5v2"/>',
  cheese: '<path d="M3 15.5L13 6.5l8 4v8.5H3z"/><path d="M3 15.5h18"/><circle cx="9" cy="17.6" r="1"/><circle cx="15.5" cy="12.8" r="1"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.4"/>',
  bowl: '<path d="M3.5 11h17a8.5 8.5 0 0 1-17 0zM9 20h6M8.5 7.5c0-1.4 1-1.6 1-3M12 7.5c0-1.4 1-1.6 1-3M15.5 7.5c0-1.4 1-1.6 1-3"/>',
  party: '<path d="M4 20l4-12 8 8z"/><path d="M13 5c0-1 .5-2 2-2M17 8c1-1 2.5-1 3.5 0M15 11l3-1M10 4l.5 2"/>',
  box: '<path d="M3.5 8L12 3.5 20.5 8v8L12 20.5 3.5 16z"/><path d="M3.5 8L12 12.5 20.5 8M12 12.5v8"/>',
  lemon: '<path d="M5 12c0-4.5 3.5-7.5 7-7.5S19 7.5 19 12s-3.5 7.5-7 7.5S5 16.5 5 12z"/><path d="M5 12H3.5M20.5 12H19"/>',
  wave: '<path d="M3 9c2 0 2-2 4.5-2S10 9 12 9s2.5-2 4.5-2S19 9 21 9M3 15c2 0 2-2 4.5-2s2.5 2 4.5 2 2.5-2 4.5-2 2.5 2 4.5 2"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0M12 3v2"/>',
  share: '<path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M7 11H5.5v9.5h13V11H17"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
  contrast: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" class="fill"/>',
  more: '<circle cx="6" cy="12" r="1.3" class="fill"/><circle cx="12" cy="12" r="1.3" class="fill"/><circle cx="18" cy="12" r="1.3" class="fill"/>',
  pin: '<path d="M12 21s-6-5.6-6-11a6 6 0 0 1 12 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>',
};

/** <svg> markup for an icon. size in px (default 1em follows the text size). */
export function icon(name, { size = null, label = '', cls = '' } = {}) {
  const body = P[name] || P.info;
  const dim = size ? `width="${size}" height="${size}"` : 'width="1em" height="1em"';
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" ${dim} ${a11y} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

export const ICON_NAMES = Object.keys(P);
