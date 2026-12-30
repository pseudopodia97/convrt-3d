import { Color, MeshPhysicalMaterial, MeshStandardMaterial } from "three";
import { GLOW_MIN } from "@/lib/materials/pbrPresets";
import type { FacadeStyle } from "@/types/project";
import { floorAware, openable } from "./towerState";

/**
 * Draws a furnished room behind each pane. The view ray is followed into a box the size of the
 * room, so walls, ceiling and furniture shift correctly as the camera moves. Brightness stays
 * under the bloom threshold: only light fittings get a halo.
 */
const ROOM_FUNCTIONS = /* glsl */ `
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  vec3 roomBehind(vec3 dir, vec2 wall, float home, float shared, float height, float night, out float curtain) {
    const float W = 4.8;
    const float D = 5.0;
    float cell = floor(wall.x / W);
    vec2 id = vec2(home * 1.7 + 3.1, cell + 11.0);
    float pick = hash(id);
    float tone = hash(id + 7.7);
    vec3 p = vec3(mod(wall.x, W), wall.y, 0.0);
    vec3 d = vec3(dir.x, dir.y, max(-dir.z, 0.02));
    float tx = (d.x > 0.0 ? W - p.x : p.x) / max(abs(d.x), 1e-4);
    float ty = (d.y > 0.0 ? height - p.y : p.y) / max(abs(d.y), 1e-4);
    float tz = D / d.z;
    float t = min(tx, min(ty, tz));
    vec3 hit = p + d * t;

    vec3 paint = mix(vec3(0.80, 0.76, 0.70), vec3(0.62, 0.66, 0.68), step(0.75, tone));
    vec3 oak = vec3(0.44, 0.35, 0.26);
    vec3 surface;
    if (t == ty) {
      surface = d.y > 0.0 ? vec3(0.92, 0.88, 0.82) : mix(oak, vec3(0.74, 0.70, 0.64), step(0.5, tone));
    } else if (t == tz) {
      // Back wall: some have oak panelling, all have a piece of art.
      float slats = 0.8 + 0.2 * step(0.35, fract(hit.x * 6.0));
      surface = tone < 0.4 ? oak * slats * 1.3 : paint;
      vec2 art = abs(hit.xy - vec2(W * (0.3 + 0.4 * tone), 1.65));
      if (art.x < 0.65 && art.y < 0.42) surface = mix(vec3(0.24, 0.36, 0.44), vec3(0.72, 0.52, 0.34), step(0.0, hit.y - 1.6));
    } else {
      surface = paint * 0.86;
    }
    // Light falls off from the middle of the ceiling.
    float lamp = 1.0 / (1.0 + 0.16 * dot(hit - vec3(W * 0.5, height, 2.4), hit - vec3(W * 0.5, height, 2.4)));

    // Furniture as a silhouette partway into the room.
    float reach = 2.6 / d.z;
    vec3 mid = p + d * reach;
    if (reach < t) {
      float seat = step(abs(mid.x - W * (0.35 + 0.3 * pick)), 1.1) * step(mid.y, 0.78);
      float shade = step(length(vec2(mid.x - W * (0.2 + 0.6 * tone), mid.y - 2.05) * vec2(1.0, 1.6)), 0.24);
      surface = mix(surface, vec3(0.42, 0.40, 0.37), seat);
      lamp = mix(lamp, 1.5, shade);
      surface = mix(surface, vec3(1.0, 0.82, 0.58), shade);
    }

    float evening = smoothstep(0.0, 1.0, night);
    // Rooms of one home share a mood, and dimmer levels vary smoothly, so the facade reads as
    // lived-in homes and not as an on-off grid. Even a room with its lights off catches some glow.
    float mood = mix(hash(vec2(home, 4.2)), pick, 0.4);
    float dimmer = mix(0.2, 0.8, smoothstep(0.12, 0.85, mood));
    float on = max(mix(step(pick, 0.05), dimmer, evening), shared * mix(0.3, 0.95, evening));
    vec3 lit = surface * lamp * vec3(1.0, 0.68, 0.4) * mix(0.55, 1.0, evening);
    vec3 dark = surface * mix(vec3(0.10, 0.11, 0.12) * exp(-hit.z * 0.22), vec3(0.006, 0.008, 0.013), evening);

    // Sheer curtains gathered at the sides of the room.
    float gather = 0.35 + 0.9 * hash(id + 2.3);
    float side = min(p.x, W - p.x);
    curtain = step(side, gather) * step(0.25, hash(id + 5.1));
    float folds = 0.75 + 0.25 * sin(p.x * 42.0);
    vec3 sheer = vec3(0.86, 0.72, 0.54) * folds;
    vec3 inside = mix(dark, lit, on);
    vec3 cloth = sheer * mix(mix(0.16, 0.012, evening), 0.42, on) * mix(vec3(1.0), vec3(1.0, 0.72, 0.44), on);
    return min(mix(inside, cloth, curtain * 0.8), vec3(1.08));
  }
`;

const GLASS_EMISSIVE = /* glsl */ `
  if (abs(vFace.z) > 0.5) {
    float curtain;
    vec2 wall = vec2(vPane.y + vLocal.x * vSize.x, (vLocal.y + 0.5) * vSize.y);
    totalEmissiveRadiance += roomBehind(normalize(vEye), wall, vPane.x, vPane.z, vSize.y, night, curtain);
  }
  totalEmissiveRadiance += vec3(1.0, 0.6, 0.25) * floorGlow * 0.16;
`;

/** The slab edge lights up on the floor being pointed at. */
const EDGE_GLOW = /* glsl */ `
  float edge = 1.0 - step(0.5, abs(vFace.y));
  diffuseColor.rgb *= 1.0 - 0.85 * floorGlow * edge;
  totalEmissiveRadiance += vec3(1.0, 0.44, 0.10) * floorGlow * edge * 3.0;
`;

/** Balcony ceilings glow where the uplights below would reach them. */
const SOFFIT_GLOW = /* glsl */ `
  float under = step(0.5, -vFace.y);
  vec2 spread = abs(vLocal.xz) * 2.0;
  float pool = (1.0 - 0.55 * spread.x * spread.x) * (1.0 - 0.6 * spread.y * spread.y);
  totalEmissiveRadiance += vec3(1.0, 0.68, 0.38) * under * pool * night * 0.62;
  ${EDGE_GLOW}
`;

const PALETTE: Record<FacadeStyle, { slab: string; wall: string; glass: string }> = {
  GLASS: { slab: "#dcd6cb", wall: "#cfc6b8", glass: "#26343c" },
  MODERN_CONCRETE: { slab: "#cbc6be", wall: "#c4beb5", glass: "#2a343a" },
  TERRACE: { slab: "#dad0c1", wall: "#b98f69", glass: "#2b3637" },
};

function build(style: FacadeStyle) {
  const { slab, wall, glass } = PALETTE[style];
  return {
    glass: floorAware(
      new MeshPhysicalMaterial({
        name: "facadeGlass",
        color: glass,
        roughness: 0.04,
        ior: 1.9,
        envMapIntensity: 1.15,
      }),
      GLASS_EMISSIVE,
      ROOM_FUNCTIONS,
    ),
    slabs: floorAware(new MeshStandardMaterial({ color: slab, roughness: 0.7 }), EDGE_GLOW),
    balconySlabs: floorAware(new MeshStandardMaterial({ color: slab, roughness: 0.7 }), SOFFIT_GLOW),
    walls: floorAware(new MeshStandardMaterial({ color: wall, roughness: 0.85 })),
    frames: floorAware(
      new MeshStandardMaterial({ color: "#4a3a2e", metalness: 0.75, roughness: 0.42 }),
    ),
    railGlass: floorAware(
      new MeshStandardMaterial({
        color: "#26302f",
        roughness: 0.05,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
    ),
    uplights: floorAware(
      new MeshStandardMaterial({
        color: "#000000",
        emissive: new Color("#ffb46b"),
        emissiveIntensity: 0,
      }),
      `totalEmissiveRadiance += vec3(1.0, 0.46, 0.15) * ${(GLOW_MIN * 1.5).toFixed(1)} * night;`,
    ),
    strips: floorAware(
      new MeshStandardMaterial({ color: "#d9cbb4" }),
      `totalEmissiveRadiance += vec3(1.0, 0.6, 0.28) * ${GLOW_MIN.toFixed(1)} * mix(0.12, 1.0, night);`,
    ),
    leaves: floorAware(new MeshStandardMaterial({ color: "#5d7348", roughness: 0.9 })),
  };
}

const cache = new Map<string, ReturnType<typeof build>>();
/** One shared set per facade style, and one more for the skin of an opened home. */
export function towerMaterials(style: FacadeStyle, skin = false) {
  const key = `${style}${skin}`;
  let set = cache.get(key);
  if (!set) {
    cache.set(key, (set = build(style)));
    Object.values(set).forEach((material) => openable(material, !skin));
  }
  return set;
}
