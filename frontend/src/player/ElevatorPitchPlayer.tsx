import { useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import {
  PITCH_CAPTIONS_VTT, PITCH_CHAPTERS, PITCH_POSTER_DARK, PITCH_POSTER_LIGHT,
  PITCH_TRANSCRIPT, PITCH_VIDEO_MP4, PITCH_VIDEO_WEBM,
} from '../data/mediaConstants';
import './player.css';

export interface ElevatorPitchPlayerProps {
  theme?: 'light' | 'dark';
  /** The modal variant includes its own trigger and native dialog. */
  variant?: 'inline' | 'modal';
  className?: string;
}

const DURATION = 27.3;

function timestamp(seconds: number) {
  return `0:${String(Math.floor(seconds)).padStart(2, '0')}`;
}

const icons = {
  play: <path d="M6 4.5v15L19 12Z" fill="currentColor" />,
  pause: <path d="M6 5h3v14H6zm9 0h3v14h-3z" fill="currentColor" />,
  sound: <path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />,
  muted: <path d="M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5" />,
  captions: <>
    <rect x="2" y="4" width="20" height="16" rx="4" />
    <path d="M10 10a2.5 2.5 0 1 0 0 4m8-4a2.5 2.5 0 1 0 0 4" />
  </>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  expand: <path d="m6 9 6 6 6-6" />,
};

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}

export function ElevatorPitchPlayer({ theme = 'light', variant = 'inline', className = '' }: ElevatorPitchPlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [caption, setCaption] = useState('');
  const [time, setTime] = useState(0);
  const [error, setError] = useState('');
  const modal = variant === 'modal';
  const current = PITCH_CHAPTERS.filter((chapter) => time + 0.05 >= chapter.startSec).at(-1);
  const playLabel = playing ? 'Pause' : 'Play';
  const muteLabel = muted ? 'Unmute' : 'Mute';

  async function play() {
    const media = video.current;
    if (!media) return;
    setError('');
    try {
      await media.play();
    } catch (reason) {
      // Closing or pausing during buffering cancels the pending play request.
      if (reason instanceof DOMException && reason.name === 'AbortError') return;
      setError('Playback could not start. Try Play again or read the transcript below.');
    }
  }

  function togglePlayback() {
    if (video.current?.paused) void play();
    else video.current?.pause();
  }

  function toggleMute() {
    if (!video.current) return;
    const next = !video.current.muted;
    video.current.muted = next;
    setMuted(next);
  }

  function mediaDuration() {
    const raw = video.current?.duration;
    return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : DURATION;
  }

  function seek(seconds: number) {
    if (!video.current) return;
    const clamped = Math.max(0, Math.min(mediaDuration(), seconds));
    video.current.currentTime = clamped;
    setTime(clamped);
  }

  function seekBy(delta: number) {
    const base = video.current ? video.current.currentTime : time;
    seek(base + delta);
  }

  function handlePlayerKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target) {
      if (target.isContentEditable || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return;
      if (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range') return;
    }

    if (event.key === ' ') {
      if (target && (target.tagName === 'BUTTON' || target.tagName === 'SUMMARY' || target.tagName === 'A')) return;
      event.preventDefault();
      togglePlayback();
      return;
    }

    const key = event.key.toLowerCase();
    if (key === 'k') {
      event.preventDefault();
      togglePlayback();
    } else if (key === 'm') {
      event.preventDefault();
      toggleMute();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      seekBy(-5);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      seekBy(5);
    }
  }

  function handleDialogClick(event: MouseEvent<HTMLDialogElement>) {
    const el = dialog.current;
    if (!el || event.target !== el) return;
    const rect = el.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!inside) el.close();
  }

  useEffect(() => {
    const track = video.current?.textTracks[0];
    if (!track) return;
    // Hidden tracks still deliver timed cues without covering the recorded UI.
    track.mode = captions ? 'hidden' : 'disabled';
    const update = () => {
      const cues = Array.from(track.activeCues ?? [], (cue) => (cue as VTTCue).text);
      setCaption(cues.join(' '));
    };
    track.addEventListener('cuechange', update);
    update();
    return () => track.removeEventListener('cuechange', update);
  }, [captions]);

  const player = (
    <div
      className="gf-pitch-player"
      role="group"
      aria-label="GuardFlow pitch"
      onKeyDown={modal ? undefined : handlePlayerKeyDown}
    >
      <video
        ref={video}
        tabIndex={0}
        aria-label="GuardFlow in 30 seconds"
        playsInline
        preload={modal ? 'none' : 'metadata'}
        poster={theme === 'dark' ? PITCH_POSTER_DARK : PITCH_POSTER_LIGHT}
        onPlay={({ currentTarget }) => {
          // Inline and dialog players can share a landing page. Keep one narration audible.
          document.querySelectorAll<HTMLVideoElement>('.gf-pitch-player video').forEach((other) => {
            if (other !== currentTarget) other.pause();
          });
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
        onTimeUpdate={(event) => {
          if (!event.currentTarget.seeking) setTime(event.currentTarget.currentTime);
        }}
        onSeeked={(event) => setTime(event.currentTarget.currentTime)}
        onError={() => setError('The video is unavailable. Read the transcript below.')}
        onClick={togglePlayback}
      >
        <source src={PITCH_VIDEO_MP4} type="video/mp4" />
        <source src={PITCH_VIDEO_WEBM} type="video/webm" />
        <track kind="captions" src={PITCH_CAPTIONS_VTT} srcLang="en" label="English" default />
      </video>
      {captions && <div className="gf-pitch-caption" data-testid="pitch-caption">{caption}</div>}
      <div className="gf-pitch-panel">
        <div className="gf-pitch-controls">
          <button type="button" className="gf-pitch-play" aria-label={playLabel} title={playLabel}
            onClick={togglePlayback}>
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <input type="range" min={0} max={DURATION} step={0.1} value={time}
            aria-label="Seek" aria-valuetext={`${timestamp(time)} of ${timestamp(DURATION)}`}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)}
            style={{ backgroundSize: `${time / DURATION * 100}% 4px, 100% 4px` }} />
          <span className="gf-pitch-time">{timestamp(time)} / {timestamp(DURATION)}</span>
          <button type="button" aria-label={muteLabel} title={muteLabel}
            onClick={toggleMute}>
            <Icon name={muted ? 'muted' : 'sound'} />
          </button>
          <button type="button" aria-label="Captions" title={captions ? 'Hide captions' : 'Show captions'}
            aria-pressed={captions} onClick={() => setCaptions(!captions)}>
            <Icon name="captions" />
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <div role="group" aria-label="Chapters" className="gf-pitch-chapters">
          {PITCH_CHAPTERS.map(({ id, label, startSec }) => (
            <button key={id} type="button" aria-current={current?.id === id ? 'time' : undefined}
              onClick={() => seek(startSec)}>
              <span aria-hidden="true">{timestamp(startSec)}</span>
              {label}
            </button>
          ))}
        </div>
        <details>
          <summary>Transcript <Icon name="expand" /></summary>
          <p>{PITCH_TRANSCRIPT}</p>
        </details>
      </div>
    </div>
  );

  return (
    <div className={`gf-pitch ${className}`} data-theme={theme}>
      {modal ? (
        <>
          <button ref={trigger} className="gf-pitch-watch" type="button" aria-haspopup="dialog" aria-controls={id}
            onClick={() => {
              dialog.current?.showModal();
              void play();
            }}>
            <Icon name="play" /> Watch 30s pitch
          </button>
          <dialog
            ref={dialog}
            id={id}
            aria-labelledby={`${id}-title`}
            onClick={handleDialogClick}
            onKeyDown={handlePlayerKeyDown}
            onClose={() => {
              video.current?.pause();
              trigger.current?.focus();
            }}
          >
            <div className="gf-pitch-heading">
              <h2 id={`${id}-title`}>GuardFlow in 30 seconds</h2>
              <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>
                <Icon name="close" />
              </button>
            </div>
            {player}
          </dialog>
        </>
      ) : player}
    </div>
  );
}
