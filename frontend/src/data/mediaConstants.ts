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
  { id: 'intro', label: 'What GuardFlow Is', startSec: 0.0 },
  { id: 'risk', label: 'HR Data Risk', startSec: 7.2 },
  { id: 'redact', label: 'On-Device Redaction', startSec: 16.8 },
  { id: 'permissions', label: 'Tool Permissions', startSec: 22.3 },
  { id: 'approval', label: 'Human Approval', startSec: 24.5 },
  { id: 'demo', label: 'Live Demo', startSec: 26.7 },
] as const;

// Keep the spoken text available even when the browser cannot load the media.
export const PITCH_TRANSCRIPT =
  'GuardFlow lets HR teams use AI safely, with privacy filtering and human approval built in. ' +
  'HR notes carry Social Security numbers, salaries, card numbers, and medical details. ' +
  'Prompts can leak them or change pay. GuardFlow strips SSNs, cards, IBANs, pay figures, contact details, and configured ADA or medical terms on your device before AI sees a word. ' +
  'Tool permissions hold pay changes for human approval with audit receipts. Try the live demo in your browser. Zero login.';
