// Custom fitness icon set (stroke icons, 24px grid) to match the app identity.
type P = { size?: number; className?: string; active?: boolean }
const S = ({ size = 24, className, children }: P & { children: React.ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className}>{children}</svg>
)
export const IcToday = (p: P) => (<S {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5.5" opacity={p.active ? 1 : 0.7} /><circle cx="12" cy="12" r="2" fill={p.active ? 'currentColor' : 'none'} /></S>)
export const IcFood = (p: P) => (<S {...p}><circle cx="13" cy="13" r="6.5" /><circle cx="13" cy="13" r="3" opacity={0.6} /><path d="M4 3v6.5M2.5 3v4a1.5 1.5 0 0 0 3 0V3M4 9.5V21" /></S>)
export const IcTrain = (p: P) => (<S {...p}><path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11" /><rect x="5" y="6" width="3" height="12" rx="1" fill={p.active ? 'currentColor' : 'none'} /><rect x="16" y="6" width="3" height="12" rx="1" fill={p.active ? 'currentColor' : 'none'} /></S>)
export const IcProgress = (p: P) => (<S {...p}><circle cx="12" cy="4.5" r="2" /><path d="M8 21l1.2-7.5L7 10.5l3-3h4l3 3-2.2 3L16 21" /><path d="M3 17l3-2.5M21 17l-3-2.5" opacity={0.6} /></S>)
export const IcMore = (p: P) => (<S {...p}><rect x="3.5" y="3.5" width="7" height="7" rx="2.2" /><rect x="13.5" y="3.5" width="7" height="7" rx="3.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="3.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="2.2" fill={p.active ? 'currentColor' : 'none'} /></S>)
export const IcFlame = (p: P) => (<S {...p}><path d="M12 21c-4 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.3 3.6-8 .4 1.7 1.4 2.8 2.4 3.2C11.6 6.8 13 4.4 15 3c-.3 3 3.5 5.6 3.5 11.2C18.5 18.2 16 21 12 21z" /><path d="M10 15.5l1.3-1.3 1.4 2 1.3-1.7" /></S>)
export const IcScale = (p: P) => (<S {...p}><rect x="3" y="3" width="18" height="18" rx="5" /><path d="M8 9a5.5 5.5 0 0 1 8 0" /><path d="M12 9.5l1.2-2" /></S>)
export const IcCamera = (p: P) => (<S {...p}><path d="M4 8h3l1.6-2.5h6.8L17 8h3v11H4z" /><circle cx="12" cy="13.5" r="3.4" /></S>)
export const IcWallet = (p: P) => (<S {...p}><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v4" /><rect x="4" y="7.5" width="16.5" height="12" rx="2.5" /><circle cx="16" cy="13.5" r="1.2" fill="currentColor" /></S>)
export const IcFridge = (p: P) => (<S {...p}><rect x="5.5" y="2.5" width="13" height="19" rx="2.5" /><path d="M5.5 10h13M8.5 6v1.5M8.5 13v3" /></S>)
export const IcCoach = (p: P) => (<S {...p}><path d="M4 18.5V7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8z" /><path d="M8.5 10h1.2l1.2-2 2 4 1.2-2h1.4" /></S>)
export const IcDrop = (p: P) => (<S {...p}><path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11z" /></S>)
