export const FPS = 30;
export const TOTAL = 1296;
const cuts = [0, 184, 383, 572, 747, 909, 1098, 1296];
export const SHOTS = [
  { id: 'audition', label: '01 · The audition' },
  { id: 'everybody', label: '02 · Everybody in' },
  { id: 'music', label: '03 · Inside the music' },
  { id: 'mistake', label: '04 · That’s staying' },
  { id: 'backstage', label: '05 · The feedback committee' },
  { id: 'repair', label: '06 · Nobody gets unplugged' },
  { id: 'curtain', label: '07 · Curtain call' },
].map((shot, index) => ({ ...shot, from: cuts[index], duration: cuts[index + 1] - cuts[index] }));
export const PALETTE = { dark: '#181614', ink: '#121110', cream: '#F4EFE6', gold: '#D9A75C', muted: '#B7AEA0', teal: '#537D78', red: '#A84A43' };
export const CAST = [
  { name: 'Spool', part: 'THE FIRST NOTE', color: PALETTE.gold, position: '0% 0%' },
  { name: 'Bram', part: 'THE LOW END', color: PALETTE.red, position: '100% 0%' },
  { name: 'Luma', part: 'THE HARMONY', color: PALETTE.teal, position: '0% 100%' },
  { name: 'Tick', part: 'THE HAPPY ACCIDENT', color: '#BD6D42', position: '100% 100%' },
];
