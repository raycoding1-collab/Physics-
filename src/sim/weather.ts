import { clamp, lerp, noise2, smoothstep } from './math';
import { WIND_DIR } from './waves';

/**
 * Everything the weather drives, as plain numbers so states can be blended.
 * Offsets are distances added up over time: when the wind changes, things that
 * drift with it change speed but never skip.
 */
export interface WeatherState {
  storm: number;
  wind: number;          // m/s
  cloudCover: number;    // 0..1
  cloudDensity: number;
  cloudDark: number;
  rain: number;          // 0..1
  fog: number;           // extinction per metre
  sunDim: number;        // share of direct sun or moon light that gets through
  wet: number;           // 0 dry .. 1 soaked
  foam: number;          // extra foam and streaks
  cloudX: number; cloudZ: number;
  drift: number;         // ripple drift along the wind, metres
  rainX: number; rainY: number; rainZ: number;
  sway: number;          // tree sway phase
}

export const rainFallSpeed = (wind: number) => 9 + wind * 0.08;

export class Weather {
  /** Slider value. The state follows it smoothly. */
  target = 0;
  readonly state: WeatherState;
  private vel = 0;
  private time = 0;

  constructor(storm = 0) {
    this.target = storm;
    this.state = {
      storm, wind: 0, cloudCover: 0, cloudDensity: 0, cloudDark: 0, rain: 0, fog: 0, sunDim: 1, wet: 0, foam: 0,
      cloudX: 0, cloudZ: 0, drift: 0, rainX: 0, rainY: 0, rainZ: 0, sway: 0,
    };
    this.derive();
    this.state.wet = this.wetTarget();
  }

  private wetTarget(): number { return smoothstep(0.01, 0.25, this.state.rain); }

  /** All values below are smooth functions of the one storm number. */
  private derive(): void {
    const w = this.state, s = w.storm;
    const gust = 1 + (0.1 + 0.16 * s) * 2 * (noise2(this.time * 0.35, 4.5) - 0.5);
    w.wind = (3 + 23 * Math.pow(s, 1.15)) * gust;
    w.cloudCover = lerp(0.4, 1, smoothstep(0, 0.62, s));
    w.cloudDensity = lerp(0.8, 1.7, s);
    w.cloudDark = smoothstep(0.2, 1, s);
    w.rain = smoothstep(0.38, 0.95, s);
    w.fog = 0.00022 + 0.0042 * Math.pow(s, 2.2);
    w.sunDim = lerp(1, 0.02, smoothstep(0.12, 0.72, s));
    w.foam = smoothstep(0.25, 1, s);
  }

  step(dt: number): void {
    const w = this.state;
    this.time += dt;
    // Critically damped spring: starts and stops gently however the slider moves.
    const k = 0.95, goal = clamp(this.target, 0, 1);
    const acc = k * k * (goal - w.storm) - 2 * k * this.vel;
    this.vel += acc * dt;
    w.storm = clamp(w.storm + this.vel * dt, 0, 1);
    this.derive();
    // Soaks quickly, dries slowly.
    const wt = this.wetTarget();
    w.wet += (wt - w.wet) * (1 - Math.exp(-dt / (wt > w.wet ? 3 : 14)));
    const c = 6 + w.wind * 1.1;
    w.cloudX += WIND_DIR.x * c * dt; w.cloudZ += WIND_DIR.z * c * dt;
    w.drift += (0.5 + 0.055 * w.wind) * dt;
    w.rainX += WIND_DIR.x * w.wind * 0.55 * dt; w.rainZ += WIND_DIR.z * w.wind * 0.55 * dt;
    w.rainY -= rainFallSpeed(w.wind) * dt;
    w.sway += (0.7 + 0.05 * w.wind) * dt;
  }
}

/** Blend of two states, for drawing between physics steps. */
export function blendWeather(a: WeatherState, b: WeatherState, t: number, out: WeatherState): WeatherState {
  for (const k of Object.keys(b) as (keyof WeatherState)[]) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}
