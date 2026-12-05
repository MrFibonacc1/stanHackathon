// Tiny inline icon set (16px, 1.5 stroke) so the explorer has no icon dependency.
import type { ReactNode, SVGProps } from 'react';

function Svg({ children, ...rest }: SVGProps<SVGSVGElement> & { children: ReactNode }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" {...rest}>
      {children}
    </svg>
  );
}
type P = SVGProps<SVGSVGElement>;
export const IconSearch = (p: P) => <Svg {...p}><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></Svg>;
export const IconClose = (p: P) => <Svg {...p}><path d="m4 4 8 8M12 4l-8 8" /></Svg>;
export const IconExternal = (p: P) => <Svg {...p}><path d="M9 3h4v4M13 3 7.5 8.5M11 9.5V12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2.5" /></Svg>;
export const IconCopy = (p: P) => <Svg {...p}><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" /></Svg>;
export const IconCheck = (p: P) => <Svg {...p}><path d="m3 8.5 3.2 3L13 4.5" /></Svg>;
export const IconList = (p: P) => <Svg {...p}><path d="M5.5 4h8M5.5 8h8M5.5 12h8" /><path d="M2.5 4h.01M2.5 8h.01M2.5 12h.01" /></Svg>;
export const IconCube = (p: P) => <Svg {...p}><path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5L8 1.8Z" /><path d="M2.5 5 8 8.2 13.5 5M8 8.2v6" /></Svg>;
export const IconTarget = (p: P) => <Svg {...p}><circle cx="8" cy="8" r="5" /><circle cx="8" cy="8" r="1.2" /><path d="M8 1v2M8 13v2M1 8h2M13 8h2" /></Svg>;
export const IconUpload = (p: P) => <Svg {...p}><path d="M8 10.5v-8M4.8 5.5 8 2.3l3.2 3.2M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2" /></Svg>;
export const IconSpark = (p: P) => <Svg {...p}><path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M3.6 3.6l2 2M10.4 10.4l2 2M12.4 3.6l-2 2M5.6 10.4l-2 2" /></Svg>;
export const IconChevron = (p: P) => <Svg {...p}><path d="m4 6 4 4 4-4" /></Svg>;
export const IconSend = (p: P) => <Svg {...p}><path d="M14 2 7.2 8.8M14 2 9.6 14l-2.4-5.2L2 6.4 14 2Z" /></Svg>;
export const IconRetry = (p: P) => <Svg {...p}><path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3" /></Svg>;
export const IconCoach = (p: P) => <Svg {...p}><path d="M2.5 4.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2H8l-3 2.5V11h-.5a2 2 0 0 1-2-2V4.5Z" /><path d="M6 6.7h.01M8 6.7h.01M10 6.7h.01" /></Svg>;
export const IconFlag = (p: P) => <Svg {...p}><path d="M3.5 14V2.5M3.5 3h8l-1.8 2.75L11.5 8.5h-8" /></Svg>;
export const IconUserPlus = (p: P) => <Svg {...p}><circle cx="6.5" cy="5.5" r="2.8" /><path d="M1.8 13.5c.5-2.4 2.4-4 4.7-4s4.2 1.6 4.7 4M12.5 5v4M10.5 7h4" /></Svg>;
export const IconRings = (p: P) => <Svg {...p}><circle cx="8" cy="8" r="6" /><circle cx="8" cy="8" r="3" /><circle cx="8" cy="8" r=".6" fill="currentColor" /></Svg>;
export const IconColumns = (p: P) => <Svg {...p}><rect x="1.8" y="3" width="3.4" height="10" rx="1" /><rect x="6.3" y="3" width="3.4" height="10" rx="1" /><rect x="10.8" y="3" width="3.4" height="10" rx="1" /></Svg>;
