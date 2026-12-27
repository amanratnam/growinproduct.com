import * as THREE from "three";

/* The brand in one place. Pistachio is the primary: whatever you should look
   at or press. Frost is the secondary: air, paper, surfaces. Iced denim is
   the tertiary: water, metal, distance. Navy is the ink all three share. */
export const BRAND = { pistachio: "#B9C255", frost: "#E6F1FA", denim: "#5798D7", navy: "#0D1B2B" };

/* One day still passes between the top of the page and the bottom, but every
   hour of it is mixed from those three. */
export type World = {
  zen: string; hor: string; gnd: string; floor: string;
  sun: string; cloud: string; dir: [number, number, number];
  clouds: number; stars: number; disc: number; glow: number;
  key: string; keyI: number; envI: number; fog: number;
  reflect: number; rough: number;
};

export const WORLDS = {
  /* frost morning */
  dawn: {
    zen: "#86b9e8", hor: "#f4f7e4", gnd: "#dbe8f3", floor: "#d6e5f2",
    sun: "#eef0b8", cloud: "#ffffff", dir: [-0.62, 0.26, -0.72],
    clouds: 0.9, stars: 0, disc: 10, glow: 0.3,
    key: "#fff6e2", keyI: 3.3, envI: 0.82, fog: 0.013, reflect: 0.6, rough: 0.35,
  },
  /* iced denim, wall to wall. Floors are set darker than the swatch because
     the sun lifts them: what reaches the screen is the swatch itself. */
  denim: {
    zen: "#3f82c4", hor: "#7db2e4", gnd: "#5798d7", floor: "#3573a5",
    sun: "#e6f1fa", cloud: "#b4d5f2", dir: [-0.5, 0.34, -0.8],
    clouds: 0.55, stars: 0, disc: 0, glow: 0.3,
    key: "#ffffff", keyI: 3.5, envI: 0.85, fog: 0.018, reflect: 0.6, rough: 0.3,
  },
  /* pistachio noon */
  pistachio: {
    zen: "#a3b04a", hor: "#e3e8b4", gnd: "#b9c255", floor: "#828830",
    sun: "#fdffe6", cloud: "#fbfde8", dir: [0.55, 0.42, -0.72],
    clouds: 0.85, stars: 0, disc: 8, glow: 0.3,
    key: "#fffff4", keyI: 3.1, envI: 1.0, fog: 0.014, reflect: 0.55, rough: 0.32,
  },
  dusk: {
    zen: "#12305a", hor: "#6f9cc6", gnd: "#1f4a78", floor: "#1a3e68",
    sun: "#d3dc6a", cloud: "#7fa9d2", dir: [0.62, 0.07, -0.8],
    clouds: 0.85, stars: 0.15, disc: 9, glow: 0.7,
    key: "#eef3d2", keyI: 2.7, envI: 0.95, fog: 0.016, reflect: 0.75, rough: 0.24,
  },
  night: {
    zen: "#050c17", hor: "#12304f", gnd: "#081523", floor: "#0a1a2c",
    sun: "#5798d7", cloud: "#1b3a5c", dir: [0.05, 0.02, -1],
    clouds: 0.35, stars: 1, disc: 0, glow: 0.16,
    key: "#e6f1fa", keyI: 2.1, envI: 0.75, fog: 0.018, reflect: 0.95, rough: 0.12,
  },
  above: {
    zen: "#5798d7", hor: "#e6f1fa", gnd: "#f2f8fd", floor: "#f7fbff",
    sun: "#f3f6c4", cloud: "#ffffff", dir: [-0.55, 0.2, -0.8],
    clouds: 0.5, stars: 0, disc: 12, glow: 0.5,
    key: "#fffff0", keyI: 2.9, envI: 1.1, fog: 0.012, reflect: 0, rough: 1,
  },
  /* Manhattan, an hour before sunset: the room the site opens in */
  golden: {
    zen: "#4796e6", hor: "#f8d9ae", gnd: "#e9c3a0", floor: "#8a5f3c",
    sun: "#ffc27a", cloud: "#ffe3c2", dir: [0.6, 0.27, -0.74],
    clouds: 0.62, stars: 0, disc: 14, glow: 0.24,
    key: "#ffb469", keyI: 6.4, envI: 0.6, fog: 0.002, reflect: 0.62, rough: 0.2,
  },
  meadow: {
    zen: "#8fc0ec", hor: "#eef2f0", gnd: "#d5e3ea", floor: "#a2b6c0",
    sun: "#ffffe0", cloud: "#ffffff", dir: [0.6, 0.3, -0.74],
    clouds: 0.95, stars: 0, disc: 8, glow: 0.3,
    key: "#fffff4", keyI: 3.0, envI: 1.0, fog: 0.013, reflect: 0.55, rough: 0.32,
  },
} satisfies Record<string, World>;

export type WorldName = keyof typeof WORLDS;

const lin = (hex: string) => new THREE.Color(hex);

export function palUniform() {
  return {
    zen: new THREE.Color(), hor: new THREE.Color(), gnd: new THREE.Color(),
    sun: new THREE.Color(), cloud: new THREE.Color(),
    dir: new THREE.Vector3(0, 1, 0), k: new THREE.Vector4(),
  };
}

export function setPal(u: ReturnType<typeof palUniform>, w: World) {
  u.zen.copy(lin(w.zen)); u.hor.copy(lin(w.hor)); u.gnd.copy(lin(w.gnd));
  u.sun.copy(lin(w.sun)); u.cloud.copy(lin(w.cloud));
  u.dir.set(...w.dir).normalize();
  u.k.set(w.clouds, w.stars, w.disc, w.glow);
}
