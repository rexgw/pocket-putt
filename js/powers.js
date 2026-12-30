// who: 'me' = your next shot, 'others' = everyone else, 'all' = everyone, 'course' = placed on the course
export const POWERS = {
  tornado: { name: 'Tornado', who: 'course', color: '#8fd3ff', text: 'Drops a twister on a choke point for one full round. It never touches you.', solo: false },
  power: { name: 'Power Shot', who: 'others', color: '#ff8a3d', text: 'Everyone else is locked at 200% power on their next shot. They can only aim.', solo: false },
  stun: { name: 'Stun', who: 'others', color: '#ffe14d', text: 'Everyone else aims with a wobble on their next shot.', solo: false },
  size: { name: 'Size Up', who: 'others', color: '#ff6fae', text: 'Everyone else gets a giant ball until their next shot is done.', solo: false },
  ghost: { name: 'Ghost Ball', who: 'me', color: '#c9b8ff', text: 'Your next shot passes through obstacles and other balls.', solo: true },
  magnet: { name: 'Magnet Cup', who: 'me', color: '#ff5a5a', text: 'On your next shot, the hole pulls your ball in.', solo: true },
  ice: { name: 'Ice Rink', who: 'others', color: '#7ff0ff', text: 'Everyone else slides on ice on their next shot.', solo: false },
  swap: { name: 'Swap', who: 'course', color: '#59e08c', text: 'Trade places with a random player.', solo: false },
  bomb: { name: 'Bomb', who: 'me', color: '#ff9b9b', text: 'Take your shot. When your ball stops or drops in the hole, it blows up and blasts nearby players back.', solo: false },
  rush: { name: 'COUNTDOWN', who: 'current', color: '#ffa8dc', text: 'Cuts the player who is aiming down to 5 seconds.', solo: false },
  shield: { name: 'Shield', who: 'me', color: '#ffd166', text: 'Blocks the next power-up used against you.', solo: false },
};
// simple 24x24 line icons
export const ICONS = {
  tornado: '<path d="M4 4h16M6 8h13M8 12h9M10 16h5M12 20h2"/>',
  power: '<path d="M13 2 5 13h6l-1 9 9-12h-6z"/>',
  stun: '<path d="M12 12a2 2 0 1 1 2 2 4 4 0 1 1-4-5 6.5 6.5 0 1 1-4 7M20 3v4M22 5h-4M3 4v3M4.5 5.5h-3"/>',
  size: '<circle cx="12" cy="12" r="3"/><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  ghost: '<path d="M5 21V11a7 7 0 0 1 14 0v10l-2.3-2-2.3 2-2.4-2-2.4 2-2.3-2z"/><path d="M9.5 11v.5M14.5 11v.5"/>',
  magnet: '<path d="M5 3v9a7 7 0 0 0 14 0V3h-4.5v9a2.5 2.5 0 0 1-5 0V3zM5 7.5h4.5M14.5 7.5H19"/>',
  ice: '<path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5"/>',
  swap: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>',
  bomb: '<circle cx="10" cy="14" r="7"/><path d="m15 9 2.5-2.5M17 4l1 2.5L20.5 7M21 3l-1 1"/>',
  rush: '<circle cx="12" cy="14" r="7.5"/><path d="M12 10v4l2.5 2M9.5 2.5h5M12 2.5v4M18.5 6.5l1.5 1.5"/>',
  shield: '<path d="M12 2.5 4.5 5.5V11c0 5 3.2 8.5 7.5 10.5 4.3-2 7.5-5.5 7.5-10.5V5.5z"/>',
};
export const icon = (k, s = 24) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
