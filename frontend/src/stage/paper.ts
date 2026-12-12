import {
  CanvasTexture, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, Shape, SRGBColorSpace,
} from 'three';
import type { SpanKind } from '../engine/types';
import { tokenPrefix } from '../engine/pii-core';

const labels: Record<SpanKind, string> = {
  ssn: 'SSN', compensation: 'Pay', medical: 'Medical', pan: 'Card number', iban: 'Bank account',
  email: 'Email', address: 'Address', phone: 'Phone', employee_id: 'Employee ID', custom: 'Other',
};

export const palette = {
  light: {
    canvas: '#eceee6', paper: '#ffffff', edge: '#eceee6', ticket: '#f6f7f2', line: '#ced7cd', ink: '#14232e',
    teal: '#0f6674', shield: '#be123c', verified: '#047857', folder: '#0f6674',
  },
  dark: {
    canvas: '#141513', paper: '#1c1e1b', edge: '#2f332e', ticket: '#181a17', line: '#3f453e', ink: '#eceee9',
    teal: '#4fb3bf', shield: '#f43f5e', verified: '#34d399', folder: '#157a87',
  },
};

type Palette = typeof palette.light;
type Pen = CanvasRenderingContext2D;
export const PAGE_WIDTH = 392;
export const PAGE_HEIGHT = 316;
export const ROWS = [130, 192, 254];

function texture(width: number, height: number, scale: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const pen = canvas.getContext('2d')!;
  pen.scale(scale, scale);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return { map, pen };
}

function paperGrain(ctx: Pen) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 96;
  const fibers = tile.getContext('2d')!;
  const grain = fibers.createImageData(96, 96);
  for (let i = 0; i < grain.data.length; i += 4) {
    const shade = Math.random() < 0.5 ? 255 : 0;
    grain.data[i] = grain.data[i + 1] = grain.data[i + 2] = shade;
    grain.data[i + 3] = Math.random() * 15;
  }
  fibers.putImageData(grain, 0, 0);
  return ctx.createPattern(tile, 'repeat')!;
}

export function plane(width: number, height: number, paint: (pen: Pen) => void) {
  const { pen, map } = texture(width, height, 1);
  paint(pen);
  return new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
}

// Each piece has a bevelled edge and a soft contact shadow offset from the paper.
export function paper(width: number, height: number, color: string, edge: string, lift: number, radius = 14, scale = 3) {
  const piece = new Group();
  const halfW = width / 2;
  const halfH = height / 2;
  const r = radius;
  const shape = new Shape();
  shape.moveTo(-halfW + r, -halfH);
  shape.lineTo(halfW - r, -halfH).quadraticCurveTo(halfW, -halfH, halfW, -halfH + r);
  shape.lineTo(halfW, halfH - r).quadraticCurveTo(halfW, halfH, halfW - r, halfH);
  shape.lineTo(-halfW + r, halfH).quadraticCurveTo(-halfW, halfH, -halfW, halfH - r);
  shape.lineTo(-halfW, -halfH + r).quadraticCurveTo(-halfW, -halfH, -halfW + r, -halfH);
  const stock = new ExtrudeGeometry(shape, { depth: 2, bevelThickness: 1, bevelSize: 1, bevelSegments: 3 });
  const uv = stock.getAttribute('uv');
  // Extruded faces start with UVs in paper units. Fit a single print to the front.
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / width + 0.5, uv.getY(i) / height + 0.5);

  const { map, pen } = texture(width, height, scale);
  const grain = paperGrain(pen);
  const wash = pen.createLinearGradient(0, 0, width, height);
  wash.addColorStop(0, '#ffffff12');
  wash.addColorStop(1, '#1415130d');

  function print(draw?: (pen: Pen) => void) {
    pen.save();
    pen.fillStyle = color;
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = wash;
    pen.fillRect(0, 0, width, height);
    pen.fillStyle = grain;
    pen.fillRect(0, 0, width, height);
    draw?.(pen);
    pen.restore();
    map.needsUpdate = true;
  }

  print();
  piece.add(new Mesh(stock, [new MeshBasicMaterial({ map }), new MeshLambertMaterial({ color: edge })]));

  const pad = lift * 3;
  const shadow = plane(width + 2 * pad, height + 2 * pad, (ctx) => {
    // Keep the shape outside the texture so only its blurred shadow is visible.
    ctx.shadowOffsetX = ctx.canvas.width;
    ctx.shadowBlur = lift * 1.4;
    ctx.shadowColor = '#14151366';
    ctx.fillStyle = '#141513';
    ctx.beginPath();
    ctx.roundRect(pad - ctx.canvas.width, pad, width, height, radius);
    ctx.fill();
  });
  shadow.position.set(lift * 0.25, -lift * 0.6, -2);
  piece.add(shadow);
  return { piece, print };
}

export function printNote(ctx: Pen, colors: Palette, fields: readonly SpanKind[]) {
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colors.ink;
  ctx.font = '720 38px "Bricolage Grotesque Variable", sans-serif';
  ctx.fillText('HR note', 85, 53);
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colors.shield;
  ctx.stroke(new Path2D('M51 33 L68 40 V51 Q68 65 51 73 Q34 65 34 51 V40 Z'));
  ctx.fillStyle = colors.shield;
  ctx.fill(new Path2D('M47 51 A4 4 0 1 1 55 51 L53 53 L54 60 H48 L49 53 Z'));

  ctx.fillStyle = colors.line;
  ctx.fillRect(34, 93, 324, 2);
  ROWS.forEach((y, i) => {
    const kind = fields[i];
    ctx.font = '550 25px "Atkinson Hyperlegible Next Variable", sans-serif';
    if (kind) {
      ctx.fillStyle = colors.ink;
      ctx.fillText(labels[kind], 34, y, 154);
      ctx.fillStyle = colors.shield;
      for (let j = 0; j < 9; j++) {
        ctx.beginPath();
        ctx.arc(225 + j * 15, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = colors.line;
      ctx.beginPath();
      ctx.roundRect(34, y - 5, [280, 314, 190][i], 10, 5);
      ctx.fill();
    }
  });
}

export function printToken(ctx: Pen, colors: Palette, kind: SpanKind) {
  ctx.lineWidth = 2;
  ctx.strokeStyle = colors.line;
  ctx.setLineDash([5, 5]);
  ctx.stroke(new Path2D('M66 1V81'));
  ctx.setLineDash([]);
  ctx.fillStyle = colors.verified;
  ctx.beginPath();
  ctx.arc(33, 41, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = colors.ticket;
  ctx.lineWidth = 4;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.stroke(new Path2D('M25 41 L31 47 L41 35'));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 31px "Source Code Pro Variable", monospace';
  ctx.fillStyle = colors.teal;
  ctx.fillText(`[${tokenPrefix(kind)}]`, 142, 40, 132);
}
