/**
 * Court geometry.
 *
 * All coordinates are expressed in "width units": x is divided by the frame
 * width and y is ALSO divided by the frame width (so circles stay circles and
 * the frame height is H/W).
 *
 * The 3-point line is a circle on the floor (23.75 ft from the point below
 * the rim). Seen from a camera it becomes an ellipse with horizontal
 * semi-axis `a` and vertical semi-axis `b = a * e` where e = sin(camera
 * elevation). The point on the floor beneath the rim sits `10ft * ppf *
 * cos(elevation)` below the rim in the image.
 */

export const THREE_PT_FT = 23.75;
export const RIM_HEIGHT_FT = 10;
export const NEAR_BASKET_FT = 6;
export const RIM_DIAMETER_FT = 1.5;

export interface Rim {
  x: number;
  y: number;
  d: number; // rim diameter in width units
}

export interface Arc {
  a: number; // horizontal semi-axis (width units)
  e: number; // b / a, i.e. sin(camera elevation)
  side: "lower" | "upper"; // which half of the ellipse is the visible 3pt arc
}

export interface Court {
  rim: Rim;
  arc: Arc;
}

export interface BallObs {
  x: number;
  y: number;
  r: number; // radius, width units
  src: "color" | "ai";
}

export interface PersonObs {
  x: number; // bbox left
  y: number; // bbox top
  w: number;
  h: number;
}

export function arcGeometry(c: Court) {
  const { a, e } = c.arc;
  const b = a * e;
  const cx = c.rim.x;
  const cy = c.rim.y + (RIM_HEIGHT_FT / THREE_PT_FT) * a * Math.sqrt(Math.max(0, 1 - e * e));
  return { cx, cy, a, b };
}

export function floorDistance(c: Court, p: { x: number; y: number }) {
  const g = arcGeometry(c);
  const nx = (p.x - g.cx) / g.a;
  const ny = (p.y - g.cy) / g.b;
  const norm = Math.hypot(nx, ny);
  return { norm, feet: norm * THREE_PT_FT };
}

export function defaultArcWidth(rimD: number) {
  // rim is 1.5 ft across, line radius is 23.75 ft
  return (THREE_PT_FT / RIM_DIAMETER_FT) * rimD;
}

export function defaultCourt(frameH: number): Court {
  const d = 0.05;
  return {
    rim: { x: 0.5, y: Math.min(0.3, frameH * 0.3), d },
    arc: { a: defaultArcWidth(d) * 0.8, e: 0.3, side: "lower" },
  };
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
