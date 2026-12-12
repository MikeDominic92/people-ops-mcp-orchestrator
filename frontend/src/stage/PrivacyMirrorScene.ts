import {
  AgXToneMapping, AmbientLight, CatmullRomCurve3, Color, DirectionalLight, Group, MathUtils, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, OrthographicCamera, PlaneGeometry,
  PMREMGenerator, Scene, ShaderMaterial, TubeGeometry, Vector3, WebGLRenderer,
} from 'three';
import type { SpanKind } from '../engine/types';
import { PAGE_HEIGHT, PAGE_WIDTH, ROWS, palette, paper, plane, printNote, printToken } from './paper';

export interface PrivacyMirrorScene {
  update(fields: readonly SpanKind[], paused: boolean): void;
  dispose(): void;
}

function clip() {
  const wire = new CatmullRomCurve3([
    [0, 0], [0, 50], [4, 61], [15, 65], [26, 61], [30, 50],
    [30, -12], [27, -20], [19, -23], [11, -20], [8, -12],
    [8, 37], [15, 44], [22, 37], [22, 4],
  ].map(([x, y]) => new Vector3(x, y, 0)));
  return new Mesh(new TubeGeometry(wire, 96, 2.8, 10), new MeshPhongMaterial({
    color: '#728988', specular: '#cfdad6', shininess: 24,
  }));
}

// The scan reveals an opaque ink stroke over the printed dots, then a narrow glint.
function redaction(color: string) {
  return new Mesh(new PlaneGeometry(146, 26), new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ink: { value: new Color(color) }, progress: { value: 0 } },
    vertexShader: `
      varying vec2 point;
      void main() {
        point = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec2 point;
      uniform vec3 ink;
      uniform float progress;
      void main() {
        vec2 d = abs(point - 0.5) * vec2(146., 26.) - vec2(67., 7.);
        float edge = 1. - smoothstep(4., 6., length(max(d, 0.)));
        float alpha = 1. - smoothstep(progress - 0.04, progress, point.x);
        float light = 1. - smoothstep(0., 0.26, abs(point.x - progress + 0.4 + point.y * 0.08));
        gl_FragColor = vec4(mix(ink, vec3(1.), 0.48 * light), edge * alpha);
        #include <colorspace_fragment>
      }`,
  }));
}

export function createPrivacyMirrorScene(
  canvas: HTMLCanvasElement, context: WebGL2RenderingContext, theme: keyof typeof palette,
): PrivacyMirrorScene {
  const renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: true });
  renderer.toneMapping = AgXToneMapping;
  renderer.toneMappingExposure = 1.0;
  const colors = palette[theme];
  const scene = new Scene();
  scene.background = new Color(colors.canvas);

  // Procedural softbox PMREM studio environment (zero external HDRI files)
  const pmrem = new PMREMGenerator(renderer);
  const softbox = new Scene();
  softbox.background = new Color(colors.canvas);
  const keyPanel = new Mesh(new PlaneGeometry(12, 6), new MeshBasicMaterial({ color: '#ffffff' }));
  keyPanel.position.set(-4, 6, 4);
  keyPanel.lookAt(0, 0, 0);
  const fillPanel = new Mesh(new PlaneGeometry(10, 5), new MeshBasicMaterial({ color: colors.teal }));
  fillPanel.position.set(6, -2, 3);
  fillPanel.lookAt(0, 0, 0);
  softbox.add(keyPanel, fillPanel);
  const envTarget = pmrem.fromScene(softbox, 0.04);
  scene.environment = envTarget.texture;
  keyPanel.geometry.dispose();
  (keyPanel.material as MeshBasicMaterial).dispose();
  fillPanel.geometry.dispose();
  (fillPanel.material as MeshBasicMaterial).dispose();
  pmrem.dispose();

  const camera = new OrthographicCamera(-400, 400, 225, -225, 1, 1500);
  camera.position.z = 800;
  const sun = new DirectionalLight('#ffffff', 2.0);
  sun.position.set(-3, 5, 6);
  scene.add(sun, new AmbientLight('#ffffff', 1.6));

  // Opaque matte theme-matched cyclorama backdrop
  const cyclorama = new Mesh(
    new PlaneGeometry(960, 560),
    new MeshLambertMaterial({ color: colors.canvas }),
  );
  cyclorama.position.set(0, 0, -140);
  scene.add(cyclorama);

  const stack = new Group();
  scene.add(stack);
  const folder = paper(424, 342, colors.folder, colors.teal, 22, 18, 1).piece;
  folder.position.set(-17, -4, -14);
  folder.rotation.z = 0.12;
  const leaf = paper(402, 320, colors.edge, colors.edge, 7, 14, 1).piece;
  leaf.position.set(-6, -5, -6);
  leaf.rotation.z = -0.033;
  const note = paper(PAGE_WIDTH, PAGE_HEIGHT, colors.paper, colors.edge, 6);
  note.piece.rotation.z = 0.06;
  stack.add(folder, leaf, note.piece);
  const fastener = clip();
  fastener.position.set(106, 117, 7);
  fastener.rotation.z = -0.22;
  note.piece.add(fastener);

  const scanner = plane(414, 62, (ctx) => {
    const wash = ctx.createLinearGradient(0, 0, 0, 54);
    wash.addColorStop(0, `${colors.teal}00`);
    wash.addColorStop(1, `${colors.teal}48`);
    ctx.fillStyle = wash;
    ctx.fillRect(10, 0, 394, 54);
    ctx.fillStyle = colors.teal;
    ctx.fillRect(4, 54, 406, 3);
    for (const x of [6, 408]) {
      ctx.beginPath();
      ctx.arc(x, 55, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  note.piece.add(scanner);

  const rows = ROWS.map((y) => {
    const mask = redaction(colors.shield);
    mask.position.set(89, PAGE_HEIGHT / 2 - y, 4);
    note.piece.add(mask);
    const token = paper(218, 82, colors.ticket, colors.edge, 16, 12);
    scene.add(token.piece);
    return { mask, token, y };
  });

  let fields: readonly SpanKind[] = [];
  let previous: readonly SpanKind[] | undefined;
  let elapsed = 0;
  let scanTime = 0;
  let paused = false;
  let visible = true;
  let disposed = false;
  let frame = 0;
  let last = 0;

  function print() {
    note.print((ctx) => printNote(ctx, colors, fields));
    rows.forEach(({ token }, i) => {
      const kind = fields[i];
      if (kind) token.print((ctx) => printToken(ctx, colors, kind));
    });
  }

  // Edits restart the sweep without resetting the slower motion of the paper.
  function draw() {
    const count = Math.min(fields.length, rows.length);
    const sweep = Math.min(1, scanTime / 2.6);
    const line = 78 + 246 * sweep;
    stack.position.set(count ? -114 : 0, 3 * Math.sin(elapsed), 0);
    stack.rotation.set(-0.2 + 0.025 * Math.sin(elapsed), -0.08 + 0.02 * Math.cos(elapsed), 0);
    scanner.position.set(0, PAGE_HEIGHT / 2 - line + 24, 9);
    scanner.material.opacity = Math.min(1, sweep * 12, (1 - sweep) * 7);

    rows.forEach(({ mask, y, token }, i) => {
      const card = token.piece;
      mask.visible = card.visible = i < count;
      if (!card.visible) return;
      const progress = (line - y + 6) / 34;
      mask.material.uniforms.progress.value = progress;
      const bob = Math.sin(elapsed * 1.2 + i * 2);
      const lift = MathUtils.smoothstep(progress, 0, 1) - MathUtils.smoothstep(progress, 1, 2);
      const offset = i - (count - 1) / 2;
      card.position.set(192 - 19 * Math.abs(offset) + 7 * bob + 10 * lift, -offset * 112 + 5 * bob, 55 + 8 * bob + 12 * lift);
      card.rotation.set(-0.18 + bob * 0.08, 0.16 + bob * 0.09, offset * 0.085 + 0.024 * bob);
    });
    renderer.render(scene, camera);
  }

  function tick(now: number) {
    const delta = Math.min((now - last) / 1000, 0.1);
    last = now;
    elapsed += delta;
    scanTime = (scanTime + delta) % 5;
    draw();
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (disposed || !visible || document.hidden) return;
    draw();
    last = performance.now();
    if (!paused) frame = requestAnimationFrame(tick);
  }

  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    sync();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  viewport.observe(canvas);
  document.addEventListener('visibilitychange', sync);
  resize();

  // Reprint once local typefaces arrive, including when the animation is paused.
  void Promise.all([
    document.fonts.load('720 38px "Bricolage Grotesque Variable"'),
    document.fonts.load('550 25px "Atkinson Hyperlegible Next Variable"'),
    document.fonts.load('700 31px "Source Code Pro Variable"'),
  ]).then(() => {
    if (!disposed) {
      print();
      sync();
    }
  }).catch(() => { /* The initial print remains readable with system fonts. */ });

  return {
    update(next, stop) {
      paused = stop;
      if (previous !== next) {
        // Keep the end of a growing note in view. The DOM reports the full count.
        const visibleFields = next.slice(-rows.length);
        const changed = !previous || rows.some((_, i) => visibleFields[i] !== fields[i]);
        scanTime = paused ? 2.6 : previous ? 0.4 : 0;
        previous = next;
        fields = visibleFields;
        if (changed) print();
      }
      sync();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.disconnect();
      document.removeEventListener('visibilitychange', sync);
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        for (const material of [object.material].flat()) {
          material.map?.dispose();
          material.dispose();
        }
      });
      envTarget.dispose();
      renderer.dispose();
      if (!context.isContextLost()) renderer.forceContextLoss();
    },
  };
}
