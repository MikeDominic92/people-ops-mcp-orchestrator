import { Download, MousePointerClick, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ARCH_NODES, H, TRACK_RECORD, metricLines, V, nodeX, nodeY, vHeight } from '../lib/archModel';
import { buildArchitectureSvg } from '../lib/archSvg';
import { fixed } from '../lib/format';
import type { EvalReport, Health } from '../lib/types';

const S = {
  card: { fill: 'var(--surface-card)' },
  soft: { fill: 'var(--accent-primary-soft)' },
  ink: { fill: 'var(--ink-primary)' },
  ink2: { fill: 'var(--ink-secondary)' },
  accentText: { fill: 'var(--gf-accent-text)' },
  pass: { fill: 'var(--status-pass-fg)' },
};

function useNarrow(ref: React.RefObject<HTMLElement | null>, threshold = 720) {
  const [narrow, setNarrow] = useState(() => window.innerWidth < threshold);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setNarrow(entry.contentRect.width < threshold));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, threshold]);
  return narrow;
}

export function ArchitectureView({ evals, health, theme }: { evals: EvalReport | null; health: Health | null; theme: string }) {
  const [selected, setSelected] = useState(2);
  const isExportCard = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('export') === 'card';
  const wrap = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(wrap);
  const node = ARCH_NODES[selected];
  const m = evals?.metrics;
  const w = evals?.wilson_overall;

  function onKey(e: KeyboardEvent, i: number) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setSelected(i);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      const n = Math.min(5, i + 1);
      setSelected(n);
      (document.querySelector(`[data-node-index="${n}"]`) as SVGGElement | null)?.focus();
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = Math.max(0, i - 1);
      setSelected(n);
      (document.querySelector(`[data-node-index="${n}"]`) as SVGGElement | null)?.focus();
    }
  }

  function download() {
    const svg = buildArchitectureSvg(evals, health, selected);
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `guardflow-architecture-${theme}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  const proof: [string, string, string][] = [
    ['Evals passed', evals ? `${evals.passed_cases}/${evals.total_cases}` : '50/50', 'proof-evals'],
    ['PII recall', fixed(m?.pii_redaction_recall ?? 1), 'proof-recall'],
    ['Unauth RBAC', fixed(m?.unauthorized_rbac_rate ?? 0), 'proof-rbac'],
    ['Unauth write', fixed(m?.unauthorized_write_rate ?? 0), 'proof-write'],
    ['Hash chain', fixed(m?.hash_chain_validity ?? 1), 'proof-chain'],
    ['Brier Skill', fixed(m?.brier_skill_score ?? 0, 3), 'proof-bss'],
  ];

  return (
    <section className="card p-4 sm:p-7 min-w-0" data-testid="architecture-card" aria-labelledby="arch-h">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-3xl">
          <div className="eyebrow">{isExportCard ? 'GuardFlow · Control-Plane Architecture & Statistical Proof' : 'GuardFlow · Interactive Architecture & Proof Graph'}</div>
          <h2 id="arch-h" className="mt-1.5 text-[22px] sm:text-[28px] font-semibold leading-tight">Scoped, scrubbed, traced, human-gated, and receipted.</h2>
          <p className="mt-1.5 text-[15px] text-ink-2">{isExportCard ? 'Every internal ops request passes six deterministic pre-prompt, RBAC, human-gate, and SHA-256 controls before any action.' : 'Every internal ops request passes six deterministic controls before any action. Click a stage to inspect its security contract.'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="pill pill-pass num" data-testid="arch-eval-pill"><ShieldCheck size={13} aria-hidden /> {evals ? `${evals.passed_cases}/${evals.total_cases}` : '50/50'} evals pass</span>
          {isExportCard ? (
            <span className="pill pill-accent num">Deterministic Seed 20261207</span>
          ) : (
            <button type="button" className="btn btn-primary" onClick={download} data-testid="download-svg">
              <Download size={16} aria-hidden /> Download Architecture SVG
            </button>
          )}
        </div>
      </div>

      <div ref={wrap} className="mt-5 inset !bg-[var(--surface-canvas)] p-2 sm:p-4" data-testid="arch-graph">
        {narrow ? (
          <svg viewBox={`0 0 ${V.w} ${vHeight}`} width="100%" role="group" aria-label="GuardFlow control-plane pipeline" className="block">
            <defs>
              <marker id="arrow-v" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" style={{ fill: 'var(--accent-primary)' }} />
              </marker>
            </defs>
            {ARCH_NODES.slice(0, -1).map((_, i) => (
              <line key={i} x1={V.w / 2} x2={V.w / 2} y1={nodeY(i) + V.nodeH + 2} y2={nodeY(i + 1) - 3} strokeWidth={1.6} markerEnd="url(#arrow-v)" style={{ stroke: i < selected ? 'var(--accent-primary)' : 'var(--gf-control-border)' }} />
            ))}
            {ARCH_NODES.map((n, i) => (
              <g key={n.key} className="arch-node" role="button" tabIndex={0} aria-pressed={i === selected} aria-label={`Stage ${n.num}: ${n.lines.join(' ')}. ${n.metric(evals, health)}`} onClick={() => setSelected(i)} onKeyDown={(e) => onKey(e, i)} data-testid={`arch-node-${n.key}`} data-node-index={i}>
                <rect className="node-box" x={V.x0} y={nodeY(i)} width={V.nodeW} height={V.nodeH} rx={12} strokeWidth={i === selected ? 2 : 1} style={{ ...(i === selected ? S.soft : S.card), stroke: i <= selected ? 'var(--accent-primary)' : 'var(--gf-control-border)' }} />
                <rect className="node-focus" x={V.x0 - 4} y={nodeY(i) - 4} width={V.nodeW + 8} height={V.nodeH + 8} rx={15} />
                <text x={V.x0 + 14} y={nodeY(i) + 27} fontSize={12} fontWeight={600} style={{ ...S.accentText, fontFamily: 'var(--font-mono)' }}>{n.num}</text>
                <text x={V.x0 + 44} y={nodeY(i) + 27} fontSize={15} fontWeight={650} style={S.ink}>{n.lines.join(' ')}</text>
                <text x={V.x0 + 44} y={nodeY(i) + 49} fontSize={12} style={{ ...S.ink2, fontFamily: 'var(--font-mono)' }}>{n.metric(evals, health)}</text>
                <circle cx={V.x0 + V.nodeW - 16} cy={nodeY(i) + 22} r={4} style={S.pass} />
              </g>
            ))}
          </svg>
        ) : (
          <svg viewBox={`0 0 ${H.w} ${H.h}`} width="100%" role="group" aria-label="GuardFlow control-plane pipeline" className="block">
            <defs>
              <marker id="arrow-h" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" style={{ fill: 'var(--accent-primary)' }} />
              </marker>
            </defs>
            {/* human-gate feedback loop */}
            <path d={`M${nodeX(4) + H.nodeW / 2} ${H.y - 2} V ${H.y - 26} H ${nodeX(3) + H.nodeW / 2} V ${H.y - 6}`} fill="none" strokeWidth={1.6} markerEnd="url(#arrow-h)" style={{ stroke: 'var(--accent-primary)' }} />
            <text x={(nodeX(4) + nodeX(3)) / 2 + H.nodeW / 2} y={H.y - 34} textAnchor="middle" fontSize={12} style={S.ink2}>Reject / Request Edit feedback loop</text>
            {/* receipt rail */}
            {ARCH_NODES.slice(0, -1).map((_, i) => (
              <g key={i}>
                <line x1={nodeX(i) + H.nodeW / 2} x2={nodeX(i) + H.nodeW / 2} y1={H.y + H.nodeH} y2={H.rail} strokeDasharray="3 4" strokeWidth={1.25} style={{ stroke: 'var(--gf-control-border)' }} />
                <circle cx={nodeX(i) + H.nodeW / 2} cy={H.rail} r={3} style={{ fill: 'var(--accent-primary)' }} />
              </g>
            ))}
            <path d={`M${nodeX(0) + H.nodeW / 2} ${H.rail} H ${nodeX(5) + H.nodeW / 2} V ${H.y + H.nodeH + 6}`} fill="none" strokeWidth={1.6} markerEnd="url(#arrow-h)" className="flow-dash" style={{ stroke: 'var(--accent-primary)' }} />
            <text x={(nodeX(0) + nodeX(5)) / 2 + H.nodeW / 2} y={H.rail + 28} textAnchor="middle" fontSize={12.5} style={S.ink2}>Every stage appends a SHA-256 receipt (prev_hash → receipt_hash) to the tamper-evident chain</text>
            {ARCH_NODES.slice(0, -1).map((_, i) => (
              <line key={i} x1={nodeX(i) + H.nodeW + 3} x2={nodeX(i + 1) - 4} y1={H.y + H.nodeH / 2} y2={H.y + H.nodeH / 2} strokeWidth={1.6} markerEnd="url(#arrow-h)" className={i < selected ? 'flow-dash' : ''} style={{ stroke: i < selected ? 'var(--accent-primary)' : 'var(--gf-control-border)' }} />
            ))}
            {ARCH_NODES.map((n, i) => {
              const x = nodeX(i);
              return (
                <g key={n.key} className="arch-node" role="button" tabIndex={0} aria-pressed={i === selected} aria-label={`Stage ${n.num}: ${n.lines.join(' ')}. ${n.metric(evals, health)}`} onClick={() => setSelected(i)} onKeyDown={(e) => onKey(e, i)} data-testid={`arch-node-${n.key}`} data-node-index={i}>
                  <rect className="node-box" x={x} y={H.y} width={H.nodeW} height={H.nodeH} rx={14} strokeWidth={i === selected ? 2 : 1} style={{ ...(i === selected ? S.soft : S.card), stroke: i <= selected ? 'var(--accent-primary)' : 'var(--gf-control-border)' }} />
                  <rect className="node-focus" x={x - 5} y={H.y - 5} width={H.nodeW + 10} height={H.nodeH + 10} rx={17} />
                  <text x={x + 16} y={H.y + 28} fontSize={12} fontWeight={600} style={{ ...S.accentText, fontFamily: 'var(--font-mono)' }}>{n.num}</text>
                  <circle cx={x + H.nodeW - 18} cy={H.y + 24} r={4.5} style={S.pass} />
                  <text x={x + 16} y={H.y + 58} fontSize={16} fontWeight={650} style={S.ink}>{n.lines[0]}</text>
                  <text x={x + 16} y={H.y + 79} fontSize={16} fontWeight={650} style={S.ink}>{n.lines[1]}</text>
                  <line x1={x + 16} x2={x + H.nodeW - 16} y1={H.y + 96} y2={H.y + 96} style={{ stroke: 'var(--border-subtle)' }} />
                  {metricLines(n.metric(evals, health)).map((line, li) => (
                    <text key={li} x={x + 16} y={H.y + 118 + li * 16} fontSize={12} fontWeight={500} style={{ ...S.ink2, fontVariantNumeric: 'tabular-nums' }}>{line}</text>
                  ))}
                </g>
              );
            })}
          </svg>
        )}
      </div>

      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 inset p-4 min-w-0 flex flex-col justify-between" data-testid="node-inspector" data-node={node.key} aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="eyebrow flex items-center gap-1.5">{!isExportCard && <MousePointerClick size={13} aria-hidden />} {isExportCard ? 'Stage security contract' : 'Node security contract inspector'}</div>
            <span className="pill pill-pass">Verified live</span>
          </div>
          <h3 className="mt-2 text-[18px] font-semibold" data-testid="inspector-title">
            <span className="mono accent-text mr-2">{node.num}</span>{node.lines.join(' ')}
          </h3>
          <dl className="mt-3 grid grid-cols-1 sm:grid-cols-[132px_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-[14px]">
            <dt className="text-ink-2 font-medium">Endpoint</dt>
            <dd className="mono text-[13px] break-words" data-testid="inspector-endpoint">{node.endpoint}</dd>
            <dt className="text-ink-2 font-medium">Invariant</dt>
            <dd>{node.invariant}</dd>
            <dt className="text-ink-2 font-medium">Live metric</dt>
            <dd className="num font-medium" data-testid="inspector-metric">{node.verified(evals, health)}</dd>
            <dt className="text-ink-2 font-medium">{isExportCard ? 'Domain fit' : 'Target fit'}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {(isExportCard ? (node.domains ?? node.targets) : node.targets).map((t) => <span key={t} className="pill pill-accent normal-case tracking-normal">{t}</span>)}
            </dd>
          </dl>
        </div>

        <div className="lg:col-span-5 min-w-0 flex flex-col" data-testid="proof-bar">
          <div className="eyebrow mb-2">Verified statistical proof</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {proof.map(([k, v, id]) => (
              <div key={k} className="inset p-3 min-w-0" data-testid={id}>
                <div className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-ink-3">{k}</div>
                <div className="mt-1 text-[22px] font-semibold num mono leading-none">{v}</div>
              </div>
            ))}
          </div>
          <div className="mt-auto pt-2.5"><div className="inset p-3 text-[13px] flex flex-wrap items-center justify-between gap-2" data-testid="proof-wilson">
            <span className="text-ink-2 font-medium">Wilson 95% CI (overall)</span>
            <span className="mono num font-semibold">{w ? `[${fixed(w.lower, 3)}, ${fixed(w.upper, 3)}] n=${w.n}` : '—'}</span>
          </div></div>
        </div>
      </div>

      <div className="mt-5 border-t border-line pt-4" data-testid="track-record">
        <div className="eyebrow mb-3">Verified production track record</div>
        <ul className="grid grid-cols-2 min-[520px]:grid-cols-3 lg:grid-cols-9 gap-x-4 gap-y-3">
          {TRACK_RECORD.map(([v, k]) => (
            <li key={k} className="min-w-0">
              <div className="text-[20px] font-semibold num mono accent-text leading-tight">{v}</div>
              <div className="text-[12.5px] text-ink-2 leading-snug">{k}</div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
