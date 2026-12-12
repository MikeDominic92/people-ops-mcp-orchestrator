import { useEffect, useRef, useState } from 'react';
import { PrivacyMirrorStage } from '../stage/PrivacyMirrorStage';
import type { ScanSpan } from '../engine/types';

interface Props {
  theme: 'light' | 'dark';
  text: string;
  spans: readonly ScanSpan[];
}

export default function KineticMirror({ theme, text, spans }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    // The stage owns WebGL setup and context loss. Report the surface it actually mounted.
    const el = host.current!;
    const sync = () => setLive(!!el.querySelector('canvas'));
    const observer = new MutationObserver(sync);
    observer.observe(el, { childList: true, subtree: true });
    sync();
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={host} data-stage-state={live ? 'live' : 'static'}>
      <PrivacyMirrorStage theme={theme} text={text} spans={spans} />
    </div>
  );
}
