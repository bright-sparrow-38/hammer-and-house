// teams.js — who is on the ice: the two teams, the four-rival tournament
// ladder and the rink's advertising boards. Colours and character live
// here; geometry and physics constants live in config.js.

export const TEAMS = [
  {
    id: 'lanterns', name: 'LANTERNS', short: 'LAN',
    stone: '#d7263d', stoneDark: '#8f1224', handle: '#ff5a6e',
    kit: '#d7263d', text: '#ffffff',
  },
  {
    id: 'frostbite', name: 'FROSTBITE', short: 'FRO',
    stone: '#f2b705', stoneDark: '#9c7300', handle: '#ffd94d',
    kit: '#f2b705', text: '#3a2c00',
  },
];

// Tournament ladder: four original skips, rising aim error down, strategy up.
// `error` is the standard deviation of their aim point in pixels; `smarts`
// is how often they pick the tactically right call instead of a plain draw.
// `record` is the rival's own win/loss record, not the player's career.
export const RIVALS = [
  {
    name: 'Pippa “Pebble” Okafor', team: 'PEBBLE CLUB', tier: 'CLUB NIGHT',
    error: 26, weightError: 7, smarts: 0.35, record: 'W 3 · L 9',
    line: 'First season on the ice. Friendly, fearless, frequently long.',
  },
  {
    name: 'Marcus Vale', team: 'VALE & SONS', tier: 'REGIONAL',
    error: 17, weightError: 4.5, smarts: 0.6, record: 'W 11 · L 6',
    line: 'A draw machine. Leave the house open and he will move in.',
  },
  {
    name: 'Ingrid Solberg', team: 'SOLBERG FOUR', tier: 'NATIONAL',
    error: 10, weightError: 2.6, smarts: 0.85, record: 'W 24 · L 5',
    line: 'Freezes to your counter, then dares you to move it.',
  },
  {
    name: 'The Hammer of Åre', team: 'ÅRE ELITE', tier: 'WORLD FINAL',
    error: 5.5, weightError: 1.4, smarts: 1, record: 'W 41 · L 2',
    line: 'Nobody knows her name. Everybody knows the last stone.',
  },
];

export const DIFFICULTY_LABEL = ['CLUB', 'REGIONAL', 'NATIONAL', 'WORLD'];

// Boards around the sheet: original sponsors for an original rink.
export const BOARDS = [
  'LANTERN ICE CLUB', 'PEBBLE & SONS GRANITE', 'SWEEP HARDER',
  'FROSTBITE BREWING', 'HOUSE OF CURL', 'BUTTON UP!',
];
