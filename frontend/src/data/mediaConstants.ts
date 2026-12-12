export const PITCH_VIDEO_MP4 = '/media/guardflow-pitch-30s.mp4';
export const PITCH_VIDEO_WEBM = '/media/guardflow-pitch-30s.webm';
export const PITCH_CAPTIONS_VTT = '/media/guardflow-pitch.vtt';
export const PITCH_POSTER_LIGHT = '/media/pitch-poster-light.webp';
export const PITCH_POSTER_DARK = '/media/pitch-poster-dark.webp';
export const HERO_PLATE_LIGHT = '/media/editorial-hero-light.webp';
export const HERO_PLATE_DARK = '/media/editorial-hero-dark.webp';
export const STAGE_FALLBACK_LIGHT = '/media/kinetic-stage-fallback.webp';
export const STAGE_FALLBACK_DARK = '/media/kinetic-stage-fallback-dark.webp';

export const PITCH_CHAPTERS = [
  { id: 'intro', label: 'Human Oversight', startSec: 0.0 },
  { id: 'mirror', label: 'Live Privacy Mirror', startSec: 3.3 },
  { id: 'permissions', label: 'Tool Permissions', startSec: 12.2 },
  { id: 'approval', label: 'Approve & Seal', startSec: 16.3 },
  { id: 'mcp', label: 'MCP App', startSec: 19.8 },
  { id: 'proof', label: '50/50 Proof & Demo', startSec: 25.4 },
] as const;

// Keep the spoken text available even when the browser cannot load the media.
export const PITCH_TRANSCRIPT =
  'GuardFlow keeps HR AI safe with human oversight. ' +
  'It strips SSNs, cards, IBANs, pay figures, contact details, and configured ADA or medical terms on your device before AI sees a word. ' +
  'Tool Permissions hard-block ADA exports and direct payroll writes. ' +
  'Elena Vance seals approvals into SHA-256 receipts across console and MCP App. ' +
  'On-device WebCrypto in TypeScript and Python: 50 of 50 security tests passed, zero leaks.';
