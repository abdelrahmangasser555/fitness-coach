// THE single place for the app's two scoring currencies. Every XP or Points icon, name and colour in the app
// reads from here (through components/currency.tsx). To redesign a logo, replace the file in src/assets/brand/
// or point `icon` at a new one. Nothing else needs to change.
//
//   XP      personal progress. Scaled to your own goals, drives levels, never used to rank people.
//   Points  the competitive currency of partners, families and groups. Each space sets its own values.
import xpIcon from '../assets/brand/xp.svg'
import pointsIcon from '../assets/brand/points.svg'

export const BRAND = {
  xp: {
    name: 'XP',
    short: 'XP',
    icon: xpIcon,
    color: '#8b5cff',
    glow: '#b48cff',
    gradient: 'linear-gradient(135deg, #c9a2ff 0%, #8b5cff 45%, #4b1fd6 100%)',
    tagline: 'Personal progress, scaled to your own goals',
  },
  points: {
    name: 'Points',
    short: 'pts',
    icon: pointsIcon,
    color: '#f5b81e',
    glow: '#ffd966',
    gradient: 'linear-gradient(135deg, #fff1b0 0%, #f5b81e 50%, #b86a00 100%)',
    tagline: 'What you compete on with your partner, family and groups',
  },
} as const

export type Currency = keyof typeof BRAND
