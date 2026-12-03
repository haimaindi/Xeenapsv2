export type Matrix2D = [number, number, number, number, number, number];

export const IDENTITY_MATRIX: Matrix2D = [1, 0, 0, 1, 0, 0];

export const multiplyMatrix = (m1: Matrix2D, m2: Matrix2D): Matrix2D => [
  m1[0] * m2[0] + m1[2] * m2[1],
  m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3],
  m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
  m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
];

export const applyMatrix = (m: Matrix2D, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

/**
 * Parse SVG transform attribute supporting translate, scale, rotate(angle [, cx, cy]),
 * skewX, skewY, and matrix(a, b, c, d, e, f).
 */
export const parseSvgTransformAttr = (attr: string | null): Matrix2D => {
  if (!attr) return IDENTITY_MATRIX;
  let result: Matrix2D = IDENTITY_MATRIX;
  const regex = /(translate|scale|rotate|skewX|skewY|matrix)\s*\(([^)]+)\)/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(attr)) !== null) {
    const fn = match[1].toLowerCase();
    const nums = match[2]
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));

    let m: Matrix2D = IDENTITY_MATRIX;
    if (fn === 'translate' && nums.length >= 1) {
      m = [1, 0, 0, 1, nums[0], nums[1] ?? 0];
    } else if (fn === 'scale' && nums.length >= 1) {
      m = [nums[0], 0, 0, nums[1] ?? nums[0], 0, 0];
    } else if (fn === 'rotate' && nums.length >= 1) {
      const rad = (nums[0] * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      if (nums.length >= 3) {
        const cx = nums[1];
        const cy = nums[2];
        const rot: Matrix2D = [cos, sin, -sin, cos, 0, 0];
        m = multiplyMatrix(
          [1, 0, 0, 1, cx, cy],
          multiplyMatrix(rot, [1, 0, 0, 1, -cx, -cy])
        );
      } else {
        m = [cos, sin, -sin, cos, 0, 0];
      }
    } else if (fn === 'skewx' && nums.length >= 1) {
      const t = Math.tan((nums[0] * Math.PI) / 180);
      m = [1, 0, t, 1, 0, 0];
    } else if (fn === 'skewy' && nums.length >= 1) {
      const t = Math.tan((nums[0] * Math.PI) / 180);
      m = [1, t, 0, 1, 0, 0];
    } else if (fn === 'matrix' && nums.length === 6) {
      m = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    }

    result = multiplyMatrix(result, m);
  }
  return result;
};

/**
 * Transform an SVG path data string (`M/L/H/V/C/S/Q/T/A/Z`, upper & lower case)
 * by a 2D affine matrix into absolute root coordinates.
 */
export const transformSvgPathData = (d: string, m: Matrix2D): string => {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return '';

  const out: string[] = [];
  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let lastCtrlX = 0;
  let lastCtrlY = 0;
  let lastCmdUpper = '';

  const num = () => Number(tokens[i++] ?? 0);
  const fmt = (v: number) => (Math.round(v * 100) / 100).toString();

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[a-zA-Z]$/.test(tok)) {
      cmd = tok;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        out.push('Z');
        curX = startX;
        curY = startY;
        lastCmdUpper = 'Z';
      }
      continue;
    }

    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M' || upper === 'L') {
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();
      const [tx, ty] = applyMatrix(m, x, y);
      out.push(`${upper}${fmt(tx)} ${fmt(ty)}`);
      curX = x;
      curY = y;
      lastCmdUpper = upper;
      if (upper === 'M') {
        startX = x;
        startY = y;
        cmd = isRel ? 'l' : 'L';
      }
    } else if (upper === 'H') {
      const x = (isRel ? curX : 0) + num();
      const [tx, ty] = applyMatrix(m, x, curY);
      out.push(`L${fmt(tx)} ${fmt(ty)}`);
      curX = x;
      lastCmdUpper = 'L';
    } else if (upper === 'V') {
      const y = (isRel ? curY : 0) + num();
      const [tx, ty] = applyMatrix(m, curX, y);
      out.push(`L${fmt(tx)} ${fmt(ty)}`);
      curY = y;
      lastCmdUpper = 'L';
    } else if (upper === 'C') {
      const x1 = (isRel ? curX : 0) + num();
      const y1 = (isRel ? curY : 0) + num();
      const x2 = (isRel ? curX : 0) + num();
      const y2 = (isRel ? curY : 0) + num();
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();
      const [tx1, ty1] = applyMatrix(m, x1, y1);
      const [tx2, ty2] = applyMatrix(m, x2, y2);
      const [tx, ty] = applyMatrix(m, x, y);
      out.push(`C${fmt(tx1)} ${fmt(ty1)} ${fmt(tx2)} ${fmt(ty2)} ${fmt(tx)} ${fmt(ty)}`);
      lastCtrlX = x2;
      lastCtrlY = y2;
      curX = x;
      curY = y;
      lastCmdUpper = 'C';
    } else if (upper === 'S') {
      const x1 = lastCmdUpper === 'C' || lastCmdUpper === 'S' ? 2 * curX - lastCtrlX : curX;
      const y1 = lastCmdUpper === 'C' || lastCmdUpper === 'S' ? 2 * curY - lastCtrlY : curY;
      const x2 = (isRel ? curX : 0) + num();
      const y2 = (isRel ? curY : 0) + num();
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();
      const [tx1, ty1] = applyMatrix(m, x1, y1);
      const [tx2, ty2] = applyMatrix(m, x2, y2);
      const [tx, ty] = applyMatrix(m, x, y);
      out.push(`C${fmt(tx1)} ${fmt(ty1)} ${fmt(tx2)} ${fmt(ty2)} ${fmt(tx)} ${fmt(ty)}`);
      lastCtrlX = x2;
      lastCtrlY = y2;
      curX = x;
      curY = y;
      lastCmdUpper = 'S';
    } else if (upper === 'Q') {
      const x1 = (isRel ? curX : 0) + num();
      const y1 = (isRel ? curY : 0) + num();
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();
      const [tx1, ty1] = applyMatrix(m, x1, y1);
      const [tx, ty] = applyMatrix(m, x, y);
      out.push(`Q${fmt(tx1)} ${fmt(ty1)} ${fmt(tx)} ${fmt(ty)}`);
      lastCtrlX = x1;
      lastCtrlY = y1;
      curX = x;
      curY = y;
      lastCmdUpper = 'Q';
    } else if (upper === 'T') {
      const x1 = lastCmdUpper === 'Q' || lastCmdUpper === 'T' ? 2 * curX - lastCtrlX : curX;
      const y1 = lastCmdUpper === 'Q' || lastCmdUpper === 'T' ? 2 * curY - lastCtrlY : curY;
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();
      const [tx1, ty1] = applyMatrix(m, x1, y1);
      const [tx, ty] = applyMatrix(m, x, y);
      out.push(`Q${fmt(tx1)} ${fmt(ty1)} ${fmt(tx)} ${fmt(ty)}`);
      lastCtrlX = x1;
      lastCtrlY = y1;
      curX = x;
      curY = y;
      lastCmdUpper = 'T';
    } else if (upper === 'A') {
      const rx = num();
      const ry = num();
      const rot = num();
      const large = num();
      const sweep = num();
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();
      const scaleX = Math.hypot(m[0], m[1]);
      const scaleY = Math.hypot(m[2], m[3]);
      const matrixRot = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
      const [tx, ty] = applyMatrix(m, x, y);
      out.push(
        `A${fmt(rx * scaleX)} ${fmt(ry * scaleY)} ${fmt(rot + matrixRot)} ${large} ${sweep} ${fmt(tx)} ${fmt(ty)}`
      );
      curX = x;
      curY = y;
      lastCmdUpper = 'A';
    } else {
      i++;
    }
  }

  return out.join(' ');
};

/**
 * Convert basic SVG primitive elements into standard path data strings.
 */
export const shapeElementToPathD = (el: Element): { d: string; closed: boolean } | null => {
  const tag = el.tagName.toLowerCase();

  if (tag === 'path') {
    const d = (el.getAttribute('d') || '').trim();
    if (!d) return null;
    return { d, closed: /z\s*$/i.test(d) || /[Zz]/.test(d) };
  }

  if (tag === 'rect') {
    const x = parseFloat(el.getAttribute('x') || '0');
    const y = parseFloat(el.getAttribute('y') || '0');
    const w = parseFloat(el.getAttribute('width') || '0');
    const h = parseFloat(el.getAttribute('height') || '0');
    if (w <= 0 || h <= 0) return null;
    let rx = parseFloat(el.getAttribute('rx') || el.getAttribute('ry') || '0');
    let ry = parseFloat(el.getAttribute('ry') || el.getAttribute('rx') || '0');
    rx = Math.max(0, Math.min(w / 2, Number.isFinite(rx) ? rx : 0));
    ry = Math.max(0, Math.min(h / 2, Number.isFinite(ry) ? ry : 0));

    if (rx <= 0.5 && ry <= 0.5) {
      return { d: `M${x} ${y} H${x + w} V${y + h} H${x} Z`, closed: true };
    }
    return {
      d: `M${x + rx} ${y} H${x + w - rx} Q${x + w} ${y} ${x + w} ${y + ry} V${y + h - ry} Q${x + w} ${y + h} ${x + w - rx} ${y + h} H${x + rx} Q${x} ${y + h} ${x} ${y + h - ry} V${y + ry} Q${x} ${y} ${x + rx} ${y} Z`,
      closed: true,
    };
  }

  if (tag === 'circle') {
    const cx = parseFloat(el.getAttribute('cx') || '0');
    const cy = parseFloat(el.getAttribute('cy') || '0');
    const r = parseFloat(el.getAttribute('r') || '0');
    if (r <= 0) return null;
    return {
      d: `M${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} Z`,
      closed: true,
    };
  }

  if (tag === 'ellipse') {
    const cx = parseFloat(el.getAttribute('cx') || '0');
    const cy = parseFloat(el.getAttribute('cy') || '0');
    const rx = parseFloat(el.getAttribute('rx') || '0');
    const ry = parseFloat(el.getAttribute('ry') || '0');
    if (rx <= 0 || ry <= 0) return null;
    return {
      d: `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`,
      closed: true,
    };
  }

  if (tag === 'line') {
    const x1 = parseFloat(el.getAttribute('x1') || '0');
    const y1 = parseFloat(el.getAttribute('y1') || '0');
    const x2 = parseFloat(el.getAttribute('x2') || '0');
    const y2 = parseFloat(el.getAttribute('y2') || '0');
    return { d: `M${x1} ${y1} L${x2} ${y2}`, closed: false };
  }

  if (tag === 'polygon' || tag === 'polyline') {
    const ptsAttr = (el.getAttribute('points') || '').trim();
    const nums = ptsAttr.match(/[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
    if (!nums || nums.length < 4) return null;
    const cmds: string[] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      cmds.push(`${i === 0 ? 'M' : 'L'}${nums[i]} ${nums[i + 1]}`);
    }
    const isClosed = tag === 'polygon';
    if (isClosed) cmds.push('Z');
    return { d: cmds.join(' '), closed: isClosed };
  }

  return null;
};

/**
 * Safely serialize opentype.js Path commands into an SVG path string without using
 * opentype.js's built-in `toPathData(1)` which can emit `NaN` on certain float values.
 */
export interface FontPathCommandLike {
  type: string;
  x?: number;
  y?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
}

export const serializeFontPathCommands = (
  commands: FontPathCommandLike[] | undefined | null
): string => {
  if (!commands || commands.length === 0) return '';
  const fmt = (v: number | undefined): string => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return '0';
    return (Math.round(v * 10) / 10).toString();
  };

  const parts: string[] = [];
  for (let i = 0; i < commands.length; i++) {
    const c = commands[i];
    if (c.type === 'M') {
      parts.push(`M${fmt(c.x)} ${fmt(c.y)}`);
    } else if (c.type === 'L') {
      parts.push(`L${fmt(c.x)} ${fmt(c.y)}`);
    } else if (c.type === 'Q') {
      parts.push(`Q${fmt(c.x1)} ${fmt(c.y1)} ${fmt(c.x)} ${fmt(c.y)}`);
    } else if (c.type === 'C') {
      parts.push(
        `C${fmt(c.x1)} ${fmt(c.y1)} ${fmt(c.x2)} ${fmt(c.y2)} ${fmt(c.x)} ${fmt(c.y)}`
      );
    } else if (c.type === 'Z') {
      parts.push('Z');
    }
  }
  return parts.join('');
};

/**
 * Pure TypeScript mathematical path length & anchor sampler (zero DOM reflow/layout overhead).
 * Flattens M/L/H/V/C/Q/A/Z segments into polylines, ignores pen-lift M jumps in stroke length,
 * and samples evenly by true drawn arc length.
 */
export const estimatePathLengthAndSamplesFast = (
  d: string,
  sampleCount = 20
): { totalLength: number; samples: Array<{ x: number; y: number }> } => {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) {
    return { totalLength: 40, samples: [{ x: 100, y: 100 }] };
  }

  const pts: Array<{ x: number; y: number; move: boolean }> = [];
  let i = 0;
  let cmd = '';
  let curX = 0;
  let curY = 0;
  let startX = 0;
  let startY = 0;
  let lastCtrlX = 0;
  let lastCtrlY = 0;
  let lastCmdUpper = '';

  const num = () => Number(tokens[i++] ?? 0);
  const pushPt = (x: number, y: number, move = false) => {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pts.push({ x, y, move });
    }
  };

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[a-zA-Z]$/.test(tok)) {
      cmd = tok;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        pushPt(startX, startY, false);
        curX = startX;
        curY = startY;
        lastCmdUpper = 'Z';
      }
      continue;
    }

    const isRel = cmd === cmd.toLowerCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M' || upper === 'L') {
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();
      pushPt(x, y, upper === 'M');
      curX = x;
      curY = y;
      lastCmdUpper = upper;
      if (upper === 'M') {
        startX = x;
        startY = y;
        cmd = isRel ? 'l' : 'L';
      }
    } else if (upper === 'H') {
      const x = (isRel ? curX : 0) + num();
      pushPt(x, curY, false);
      curX = x;
      lastCmdUpper = 'L';
    } else if (upper === 'V') {
      const y = (isRel ? curY : 0) + num();
      pushPt(curX, y, false);
      curY = y;
      lastCmdUpper = 'L';
    } else if (upper === 'C' || upper === 'S') {
      const x1 =
        upper === 'C'
          ? (isRel ? curX : 0) + num()
          : lastCmdUpper === 'C' || lastCmdUpper === 'S'
          ? 2 * curX - lastCtrlX
          : curX;
      const y1 =
        upper === 'C'
          ? (isRel ? curY : 0) + num()
          : lastCmdUpper === 'C' || lastCmdUpper === 'S'
          ? 2 * curY - lastCtrlY
          : curY;
      const x2 = (isRel ? curX : 0) + num();
      const y2 = (isRel ? curY : 0) + num();
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();

      for (let s = 1; s <= 6; s++) {
        const t = s / 6;
        const u = 1 - t;
        const px =
          u * u * u * curX +
          3 * u * u * t * x1 +
          3 * u * t * t * x2 +
          t * t * t * x;
        const py =
          u * u * u * curY +
          3 * u * u * t * y1 +
          3 * u * t * t * y2 +
          t * t * t * y;
        pushPt(px, py, false);
      }
      lastCtrlX = x2;
      lastCtrlY = y2;
      curX = x;
      curY = y;
      lastCmdUpper = upper;
    } else if (upper === 'Q' || upper === 'T') {
      const x1 =
        upper === 'Q'
          ? (isRel ? curX : 0) + num()
          : lastCmdUpper === 'Q' || lastCmdUpper === 'T'
          ? 2 * curX - lastCtrlX
          : curX;
      const y1 =
        upper === 'Q'
          ? (isRel ? curY : 0) + num()
          : lastCmdUpper === 'Q' || lastCmdUpper === 'T'
          ? 2 * curY - lastCtrlY
          : curY;
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();

      for (let s = 1; s <= 5; s++) {
        const t = s / 5;
        const u = 1 - t;
        pushPt(
          u * u * curX + 2 * u * t * x1 + t * t * x,
          u * u * curY + 2 * u * t * y1 + t * t * y,
          false
        );
      }
      lastCtrlX = x1;
      lastCtrlY = y1;
      curX = x;
      curY = y;
      lastCmdUpper = upper;
    } else if (upper === 'A') {
      const rx = Math.abs(num());
      const ry = Math.abs(num());
      num(); // rot
      num(); // large
      num(); // sweep
      const x = (isRel ? curX : 0) + num();
      const y = (isRel ? curY : 0) + num();
      const midX = (curX + x) / 2;
      const midY = (curY + y) / 2;
      pushPt(midX, midY + Math.min(rx, ry) * 0.15, false);
      pushPt(x, y, false);
      curX = x;
      curY = y;
      lastCmdUpper = 'A';
    } else {
      i++;
    }
  }

  if (pts.length === 0) {
    return { totalLength: 40, samples: [{ x: 100, y: 100 }] };
  }
  if (pts.length === 1) {
    return { totalLength: 8, samples: [{ x: pts[0].x, y: pts[0].y }] };
  }

  const cumDist: number[] = [0];
  let total = 0;
  for (let k = 1; k < pts.length; k++) {
    // Pen-lift moves (M) do not consume Canvas setLineDash stroke length
    const seg = pts[k].move
      ? 0
      : Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y);
    total += seg;
    cumDist.push(total);
  }

  if (total < 1) {
    return {
      totalLength: 4,
      samples: [
        { x: pts[0].x, y: pts[0].y },
        { x: pts[pts.length - 1].x, y: pts[pts.length - 1].y },
      ],
    };
  }

  const steps = Math.max(2, sampleCount);
  const samples: Array<{ x: number; y: number }> = [];
  let segIdx = 0;

  for (let s = 0; s <= steps; s++) {
    const target = (s / steps) * total;
    while (segIdx < cumDist.length - 2 && cumDist[segIdx + 1] < target) {
      segIdx++;
    }
    const segStart = cumDist[segIdx];
    const segEnd = cumDist[segIdx + 1];
    const segLen = Math.max(0.0001, segEnd - segStart);
    const frac = Math.max(0, Math.min(1, (target - segStart) / segLen));
    const a = pts[segIdx];
    const b = pts[segIdx + 1];
    samples.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
    });
  }

  return { totalLength: Math.max(1, total), samples };
};

