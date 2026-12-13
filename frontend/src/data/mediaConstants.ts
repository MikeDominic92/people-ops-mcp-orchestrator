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
  { id: 'mirror', label: 'Live Privacy Mirror', startSec: 3.7 },
  { id: 'desk', label: 'Plain-English Desk', startSec: 10.4 },
  { id: 'more', label: 'More Details & Proof', startSec: 16.4 },
  { id: 'approval', label: 'Approve & Seal', startSec: 22.1 },
  { id: 'proof', label: '50/50 Proof & Demo', startSec: 24.0 },
] as const;

// Keep the spoken text available even when the browser cannot load the media.
export const PITCH_TRANSCRIPT =
  'GuardFlow keeps HR AI safe with human oversight. ' +
  'It strips Social Security numbers, salaries, cards, and medical notes locally before AI sees a word. ' +
  'HR teams review one case at a time with plain-English redaction and two-person approval rules. ' +
  'One click opens More details for cryptographic receipts, tamper checks, and policy proofs. ' +
  'Every approval is human-signed across fifty verified tests, with zero leaks.';
