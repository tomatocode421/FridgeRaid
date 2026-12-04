// Flat illustrations drawn for this app: a cheerful chef in a line-drawn kitchen (welcome screen and home banner).
// Colours come from CSS variables so they follow light and dark mode.

/** A chef stirring a pot, with shelves, pans and jars sketched behind. */
export function chefArt(cls = 'chef-art') {
  return `<svg class="${cls}" viewBox="0 0 360 300" role="img" aria-label="A cheerful chef stirring a pot in a cosy kitchen">
  <g fill="none" stroke="var(--art-line)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M18 70h120M24 70v-8M132 70v-8"/>
    <path d="M34 62c0-12 8-18 18-18s18 6 18 18z"/><path d="M52 44v-6"/>
    <path d="M82 62V40h18v22M86 40v-6h10v6"/>
    <path d="M108 62c0-8 6-12 12-12s12 4 12 12z"/>
    <path d="M226 54h116M232 54v-7M336 54v-7"/>
    <path d="M240 47V30h16v17M244 30v-5h8v5"/><path d="M264 47V26h22v21M268 26c0-6 14-6 14 0"/><path d="M296 47c0-9 7-14 14-14s14 5 14 14z"/>
    <path d="M300 70v40M292 110h16M300 70l-12 8M300 70l12 8"/>
    <path d="M20 250h320"/><path d="M28 250v38M332 250v38"/>
    <path d="M40 120h56v52H40zM40 146h56M60 132h16M60 158h16"/>
    <path d="M262 132c0-14 10-22 22-22s22 8 22 22v40h-44z"/><path d="M262 150h44"/>
    <circle cx="316" cy="214" r="12"/><path d="M316 202v-10M310 196l6-4 6 4"/>
    <path d="M30 228c8-10 22-10 30 0M44 220v-10"/>
  </g>
  <g>
    <ellipse cx="180" cy="252" rx="92" ry="9" fill="var(--art-shadow)"/>
    <!-- body -->
    <path d="M118 250c0-56 26-92 62-92s62 36 62 92z" fill="var(--art-chef)"/>
    <path d="M152 250c0-34 12-60 28-60s28 26 28 60z" fill="var(--art-apron)"/>
    <path d="M168 196h24" stroke="var(--art-chef)" stroke-width="3" stroke-linecap="round"/>
    <!-- head -->
    <circle cx="180" cy="128" r="30" fill="var(--art-skin)"/>
    <path d="M160 140c6 8 14 11 20 11s14-3 20-11" fill="none" stroke="var(--art-chef-dark)" stroke-width="3" stroke-linecap="round"/>
    <path d="M166 122c2-3 6-3 8 0M186 122c2-3 6-3 8 0" fill="none" stroke="var(--art-chef-dark)" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="164" cy="134" r="4" fill="var(--art-cheek)"/><circle cx="196" cy="134" r="4" fill="var(--art-cheek)"/>
    <path d="M168 147c8 4 16 4 24 0" fill="none" stroke="var(--art-chef-dark)" stroke-width="2.4" stroke-linecap="round"/>
    <!-- hat -->
    <path d="M150 104h60v-10H150z" fill="var(--art-hat)" stroke="var(--art-chef-dark)" stroke-width="2"/>
    <path d="M152 94c-14-2-18-22-4-28 4-16 26-18 32-6 8-12 30-8 30 8 14 4 10 26-4 26z" fill="var(--art-hat)" stroke="var(--art-chef-dark)" stroke-width="2"/>
    <!-- arms and spoon -->
    <path d="M128 214c10 8 26 14 40 14" fill="none" stroke="var(--art-chef)" stroke-width="16" stroke-linecap="round"/>
    <path d="M232 214c-10 8-24 14-36 14" fill="none" stroke="var(--art-chef)" stroke-width="16" stroke-linecap="round"/>
    <path d="M214 228l26-62" stroke="var(--art-spoon)" stroke-width="5" stroke-linecap="round"/>
    <!-- pot -->
    <path d="M132 220h96v20a14 14 0 0 1-14 14h-68a14 14 0 0 1-14-14z" fill="var(--art-pot)"/>
    <path d="M124 220h112" stroke="var(--art-chef-dark)" stroke-width="5" stroke-linecap="round"/>
    <path d="M160 206c0-8 6-8 6-16M180 206c0-8 6-8 6-16M200 206c0-8 6-8 6-16" fill="none" stroke="var(--art-line)" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="232" cy="80" r="5" fill="var(--art-chef)"/><circle cx="246" cy="96" r="3" fill="var(--art-chef)"/>
    <circle cx="118" cy="84" r="4" fill="var(--art-chef)"/>
  </g>
</svg>`;
}
