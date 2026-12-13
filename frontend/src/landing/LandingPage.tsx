import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GridIcon, LabIcon, LedgerIcon, Mark, MoonIcon, SunIcon } from '../components/Icons';
import { CATEGORY } from '../components/Redaction';
import { HERO_PLATE_DARK, HERO_PLATE_LIGHT, PITCH_CHAPTERS, STAGE_FALLBACK_DARK, STAGE_FALLBACK_LIGHT } from '../data/mediaConstants';
import type { ScanSpan } from '../engine/types';
import { ElevatorPitchPlayer } from '../player/ElevatorPitchPlayer';
import { followRoute } from '../router';
import { LS_KEY, PROFILES, readPrefs, writePrefs, type DetailMode, type Prefs } from './preferences';
import { PrivacyMirror, SAMPLES } from './PrivacyMirror';
import { ProofLedger } from './ProofLedger';
import { useMirror } from './useMirror';
import '../styles/landing.css';

const KineticMirror = lazy(() => import('./KineticMirror'));
const plate = (theme: Prefs['theme']) => theme === 'dark' ? HERO_PLATE_DARK : HERO_PLATE_LIGHT;
const stagePlate = (theme: Prefs['theme']) => theme === 'dark' ? STAGE_FALLBACK_DARK : STAGE_FALLBACK_LIGHT;

function Arrow() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12h16m-7-7 7 7-7 7" />
    </svg>
  );
}

function Navigation({ theme, onToggle }: { theme: Prefs['theme']; onToggle: () => void }) {
  return (
    <header className="overview-bar">
      <nav className="landing-width" aria-label="Main navigation">
        <a href="#overview" className="overview-brand">
          <Mark width={34} height={34} />
          GuardFlow
        </a>
        <a href="#overview" aria-current="page">Overview</a>
        <a href="/console" onClick={followRoute}>Live Demo <Arrow /></a>
        <a href="#pitch" className="nav-pitch" aria-label="Watch 30s pitch">
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.7" />
            <path d="M10 7.5v9l6.5-4.5z" fill="currentColor" />
          </svg>
          <span>Watch 30s pitch</span>
        </a>
        <button type="button" className="overview-theme" data-testid="theme-toggle" onClick={onToggle}
          aria-pressed={theme === 'dark'} aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}>
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
      </nav>
    </header>
  );
}

function Hero({ theme }: { theme: Prefs['theme'] }) {
  return (
    <div className="overview-hero">
      <div className="hero-head">
        <span className="hero-kicker">People Ops Privacy Desk</span>
        <h1><span className="hero-hook">Let HR teams use <em>AI safely.</em></span></h1>
      </div>
      <p className="hero-sub">Strip SSNs, salaries, card numbers, IBANs, and ADA notes on your device before AI ever sees a word.</p>
      <div className="hero-actions">
        <a href="/console" className="open-demo" onClick={followRoute} data-testid="open-demo">
          Open Live Browser Demo (Zero Login) <Arrow />
        </a>
        <ElevatorPitchPlayer theme={theme} variant="modal" />
      </div>
      <img className="hero-illustration" src={plate(theme)} width="1920" height="1080" fetchPriority="high"
        alt="Two HR colleagues screen personal details before passing a note to AI." />
    </div>
  );
}

function Pitch({ theme, text, spans }: { theme: Prefs['theme']; text: string; spans: readonly ScanSpan[] }) {
  const stage = useRef<HTMLDivElement>(null);
  const [showStage, setShowStage] = useState(false);
  useEffect(() => {
    // Keep the whole Three.js chunk off the network when motion is reduced or WebGL2 is unavailable.
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const hasWebGL2 = () => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' });
        if (!gl) return false;
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return true;
      } catch {
        return false;
      }
    };
    const sync = () => setShowStage(!motion.matches && hasWebGL2());
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        sync();
        motion.addEventListener('change', sync);
        observer.disconnect();
      }
    }, { rootMargin: '700px 0px' });
    observer.observe(stage.current!);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', sync);
    };
  }, []);

  const still = <img data-stage-state="static" src={stagePlate(theme)} width="1920" height="1080" alt="" />;
  return (
    <section id="pitch" className="pitch-showcase" aria-label="GuardFlow walkthrough">
      <div id="pitch-video">
        <h2>GuardFlow in 30 seconds</h2>
        <p>Follow a pay request from intake to approval. {PITCH_CHAPTERS.length} chapters with captions and a transcript.</p>
        <ElevatorPitchPlayer theme={theme} variant="inline" />
      </div>
      <div id="privacy-stage">
        <h2>Kinetic privacy mirror</h2>
        <p>Check each token below. The 3D view follows the last three fields.</p>
        <div ref={stage}>
          <Suspense fallback={still}>
            {showStage ? <KineticMirror theme={theme} text={text} spans={spans} /> : still}
          </Suspense>
          <div className="stage-summary">
            <span>{spans.length} {spans.length === 1 ? 'field' : 'fields'} in your note</span>
            <a href="#mirror-input">Edit HR note <Arrow /></a>
          </div>
          <dl className="stage-fields" aria-label="Tokens from your HR note">
            {spans.map(({ start, kind, token }) => (
              <div key={start}><dt>{CATEGORY[kind]}</dt><dd>{token}</dd></div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

function Permissions({ detailMode, onDetailMode }: { detailMode: DetailMode; onDetailMode: (m: DetailMode) => void }) {
  const plain = detailMode === 'less';
  return (
    <section className="permission-flow" aria-labelledby="flow-title">
      <div className="permission-head">
        <h2 id="flow-title">How tool permissions and human approval work</h2>
        <div className="landing-detail-toggle" role="group" aria-label="Detail level" data-testid="landing-detail-toggle">
          <button
            type="button"
            className="landing-detail-btn"
            aria-pressed={plain}
            onClick={() => onDetailMode('less')}
            data-testid="landing-detail-less"
          >
            Less details
          </button>
          <button
            type="button"
            className="landing-detail-btn"
            aria-pressed={!plain}
            onClick={() => onDetailMode('more')}
            data-testid="landing-detail-more"
          >
            More details
          </button>
        </div>
      </div>
      <div className="permission-cards">
        <article>
          <LabIcon width={28} height={28} />
          <h3>1. On-Device Redaction</h3>
          <p>
            {plain
              ? 'Your browser replaces sensitive details with private placeholders, then scans the draft again. The same salary gets the same placeholder each time.'
              : 'Your browser replaces sensitive details with HMAC-SHA256 tokens, then scans the draft again. The same salary gets the same token each time.'}
          </p>
        </article>
        <article>
          <GridIcon width={28} height={28} />
          <h3>2. {plain ? 'AI Tool Controls' : 'Tool Permissions'}</h3>
          <p>
            {plain
              ? 'Each tool checks the requester’s role and two-person approval rules. AI can draft a checklist, while pay changes stop for human approval.'
              : 'Each MCP tool checks RBAC scopes and separation-of-duties rules (SOD-01 to SOD-03). AI can draft a checklist, while pay writes stop for human approval.'}
          </p>
        </article>
        <article>
          <LedgerIcon width={28} height={28} />
          <h3>3. {plain ? 'Tamper-Evident Approval Proof' : 'Linked SHA-256 Audit Receipts'}</h3>
          <p>Elena Vance (HR Business Partner) reviews each case. Her decision links to the previous record so an auditor can spot later edits.</p>
        </article>
      </div>
    </section>
  );
}

function Scenarios() {
  return (
    <section className="scenario-starters" id="scenarios" aria-labelledby="scenarios-title">
      <h2 id="scenarios-title">Try a real-world HR scenario</h2>
      <div>
        {PROFILES.map((profile) => (
          <a key={profile.id} href={`/console?profile=${profile.id}`} onClick={followRoute}>
            <span>{profile.name}</span>
            <span>{profile.sample_workflow_title}</span>
            <Arrow />
          </a>
        ))}
      </div>
    </section>
  );
}

export default function LandingPage() {
  const [theme, setTheme] = useState<Prefs['theme']>(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const [detailMode, setDetailModeState] = useState<DetailMode>(() => readPrefs().detailMode);
  const [text, setText] = useState(SAMPLES[0].text);
  const scan = useMirror(text);

  useLayoutEffect(() => {
    // A deep link can arrive before this route's lazy chunk has mounted.
    const hash = window.location.hash.slice(1);
    if (hash) document.getElementById(hash)?.scrollIntoView();
  }, []);

  useEffect(() => {
    function syncPrefsFromStorage(event: StorageEvent) {
      if (event.key !== LS_KEY && event.key !== null) return;
      const next = readPrefs();
      document.documentElement.dataset.theme = next.theme;
      document.documentElement.style.colorScheme = next.theme;
      setTheme(next.theme);
      setDetailModeState(next.detailMode);
    }
    window.addEventListener('storage', syncPrefsFromStorage);
    return () => window.removeEventListener('storage', syncPrefsFromStorage);
  }, []);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    writePrefs({ ...readPrefs(), theme: next });
    setTheme(next);
  }

  function handleDetailMode(next: DetailMode) {
    writePrefs({ ...readPrefs(), detailMode: next });
    setDetailModeState(next);
  }

  return (
    <div className="landing" id="overview" data-testid="landing-page" data-detail-mode={detailMode} data-ready={scan !== undefined}>
      <a className="skip-link" href="#mirror-input">Skip to the live privacy mirror</a>
      <Navigation theme={theme} onToggle={toggleTheme} />
      <main className="landing-width">
        <Hero theme={theme} />
        <PrivacyMirror text={text} onEdit={setText} scan={scan} />
        <p className="trust-strip" data-testid="trust-strip">
          {detailMode === 'less' ? (
            <>
              <strong>Built by Michael Hoang</strong> · Private on-device redaction · Automatic SSN, card &amp; IBAN checks · Role-based AI tool controls · Tamper-evident approval proof
            </>
          ) : (
            <>
              <strong>Built by Michael Hoang</strong> · On-device WebCrypto · Luhn, Mod-97 &amp; Unicode confusable checks · Role-based Tool Permissions · Linked SHA-256 receipts
            </>
          )}
        </p>
        <Pitch theme={theme} text={text} spans={scan?.spans ?? []} />
        <ProofLedger />
        <Permissions detailMode={detailMode} onDetailMode={handleDetailMode} />
        <Scenarios />
      </main>
      <footer className="landing-width overview-footer">
        <span>GuardFlow by Michael Hoang</span>
        <a href="https://github.com/MikeDominic92/people-ops-mcp-orchestrator" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a href="https://mikedominic-portfolio-26.netlify.app" target="_blank" rel="noopener noreferrer">Portfolio Hub</a>
        <a href="#overview">Back to top <Arrow /></a>
      </footer>
    </div>
  );
}
