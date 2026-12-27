import type { Vec3 } from './math';
import { Body, type Shape } from './physics/body';

export type ObjectKind = 'crate' | 'ball' | 'plank' | 'steel';

interface Spec { half: Vec3; sphere: boolean; density: number; friction: number; bounce: number }

/** Things you can throw. Densities are in kg per cubic metre; water is 1025. */
export const OBJECTS: Record<ObjectKind, Spec> = {
  crate: { half: { x: 0.5, y: 0.5, z: 0.5 }, sphere: false, density: 480, friction: 0.65, bounce: 0.1 },
  ball: { half: { x: 0.45, y: 0.45, z: 0.45 }, sphere: true, density: 55, friction: 0.5, bounce: 0.65 },
  plank: { half: { x: 1.3, y: 0.07, z: 0.22 }, sphere: false, density: 600, friction: 0.6, bounce: 0.1 },
  steel: { half: { x: 0.32, y: 0.32, z: 0.32 }, sphere: true, density: 4200, friction: 0.4, bounce: 0.15 },
};

/** A thrown or placed object. */
export class Prop extends Body {
  /** 0..1, how wet the surface is. */
  wet = 0;
  /** Drops from 1 to 0 when the object is being removed. */
  life = 1;
  dying = false;
  readonly seed: number;
  constructor(readonly kind: ObjectKind, position: Vec3, seed: number, scale = 1) {
    const s = OBJECTS[kind];
    const shape: Shape = { half: { x: s.half.x * scale, y: s.half.y * scale, z: s.half.z * scale }, sphere: s.sphere };
    super({ shape, position, density: s.density, friction: s.friction, bounce: s.bounce });
    this.seed = seed;
  }
}
