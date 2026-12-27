import { makeScenery } from './scenery';
import { makeIsland } from './terrain';
import { WaveField } from './waves';
import { blendWeather, Weather, type WeatherState } from './weather';

export const STEP = 1 / 120;
const MAX_STEPS = 12;

/** The whole world without any drawing. Runs in the browser and in plain Node. */
export class Simulation {
  readonly terrain = makeIsland();
  readonly scenery = makeScenery(this.terrain);
  readonly weather: Weather;
  /** Waves at the latest physics step. */
  readonly waves = new WaveField(this.terrain);
  time = 0;
  private rest = 0;
  private prevWeather: WeatherState;

  /** State blended to the moment being drawn. Objects and water both use it, so they line up. */
  readonly drawWaves = new WaveField(this.terrain);
  readonly drawWeather: WeatherState;
  drawTime = 0;
  alpha = 1;

  constructor(storm = 0) {
    this.weather = new Weather(storm);
    this.prevWeather = { ...this.weather.state };
    this.drawWeather = { ...this.weather.state };
    this.waves.set(0, storm);
    this.blend(1);
  }

  /** Advances by real time in fixed steps and leaves the remainder for the next call. */
  advance(dt: number): void {
    this.rest += dt;
    let n = 0;
    while (this.rest >= STEP) {
      if (n++ >= MAX_STEPS) { this.rest = 0; break; } // too slow to keep up: slow down time instead
      this.step();
      this.rest -= STEP;
    }
    this.blend(this.rest / STEP);
  }

  step(): void {
    Object.assign(this.prevWeather, this.weather.state);
    this.time += STEP;
    this.weather.step(STEP);
    this.waves.set(this.time, this.weather.state.storm);
  }

  private blend(alpha: number): void {
    this.alpha = alpha;
    this.drawTime = this.time + (alpha - 1) * STEP;
    blendWeather(this.prevWeather, this.weather.state, alpha, this.drawWeather);
    this.drawWaves.set(this.drawTime, this.drawWeather.storm);
  }
}
