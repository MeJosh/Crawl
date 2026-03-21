import Phaser from 'phaser';
import { DEPTH } from './depths';
import {
  TORCH_DARKNESS_ALPHA,
  TORCH_FLICKER_SPEED,
  TORCH_FLICKER_AMPLITUDE,
  TORCH_FLICKER_NOISE,
} from '@/config';

const TEXTURE_KEY = '__darknessLight';

/**
 * Pixel radius of the pre-generated gradient texture.
 * Must be larger than the largest light-source radius you ever pass in.
 */
const BASE_TEXTURE_RADIUS = 256;

/**
 * Fraction of BASE_TEXTURE_RADIUS that is solid white (fully lit).
 * The remaining outer fraction fades to transparent (feather zone).
 */
const SOLID_FRACTION = 0.7;

interface LightEntry {
  x: number;
  y: number;
  radiusPx: number;
  flicker: boolean;
}

export class DarknessLayer {
  private readonly darkness: Phaser.GameObjects.RenderTexture;
  private readonly eraser: Phaser.GameObjects.Image;
  private readonly lights = new Map<string | number, LightEntry>();
  private enabled = true;

  constructor(scene: Phaser.Scene, mapPixelWidth: number, mapPixelHeight: number) {
    // Build a radial-gradient texture once per scene using the native Canvas 2D
    // API so we get a smooth per-pixel alpha channel for erase().
    if (!scene.textures.exists(TEXTURE_KEY)) {
      const r  = BASE_TEXTURE_RADIUS;
      const ct = scene.textures.createCanvas(TEXTURE_KEY, r * 2, r * 2)!;
      const ctx = (ct.getSourceImage() as HTMLCanvasElement).getContext('2d')!;
      const grad = ctx.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0,            'rgba(255,255,255,1.0)');
      grad.addColorStop(SOLID_FRACTION, 'rgba(255,255,255,1.0)');
      grad.addColorStop(1.0,           'rgba(255,255,255,0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, r * 2, r * 2);
      ct.refresh();
    }

    // Off-scene image: never rendered directly, only used as an erase stamp.
    this.eraser = new Phaser.GameObjects.Image(scene, 0, 0, TEXTURE_KEY);
    this.eraser.setOrigin(0, 0);

    this.darkness = scene.add
      .renderTexture(0, 0, mapPixelWidth, mapPixelHeight)
      .setOrigin(0, 0)
      .setDepth(DEPTH.DARKNESS);

    scene.input.keyboard!.on('keydown-K', () => this.toggle());
  }

  /**
   * Add or update a light source.
   * @param id     Stable identifier (e.g. 'player', or a numeric entity id).
   * @param x      World-space pixel X of the light centre.
   * @param y      World-space pixel Y of the light centre.
   * @param radiusPx  Pixel radius of the solid inner lit area (before feathering).
   * @param flicker   Whether to animate with a torch-flicker effect (default true).
   */
  setLight(
    id: string | number,
    x: number,
    y: number,
    radiusPx: number,
    flicker = true,
  ): void {
    this.lights.set(id, { x, y, radiusPx, flicker });
  }

  removeLight(id: string | number): void {
    this.lights.delete(id);
  }

  toggle(): void {
    this.enabled = !this.enabled;
    this.darkness.setVisible(this.enabled);
  }

  /** Call once per frame from the scene's update(). */
  update(time: number): void {
    if (!this.enabled) return;

    this.darkness.clear();
    this.darkness.fill(0x000000, TORCH_DARKNESS_ALPHA);

    for (const light of this.lights.values()) {
      const flickerScale = light.flicker
        ? 1
          + Math.sin(time * TORCH_FLICKER_SPEED) * TORCH_FLICKER_AMPLITUDE
          + (Math.random() - 0.5) * TORCH_FLICKER_NOISE
        : 1;

      // Scale the base texture so its solid zone (SOLID_FRACTION of the radius)
      // matches the requested pixel radius after flicker.
      const solidR  = light.radiusPx * flickerScale;
      const scale   = solidR / (BASE_TEXTURE_RADIUS * SOLID_FRACTION);
      const totalR  = BASE_TEXTURE_RADIUS * scale; // half-width of scaled texture

      this.eraser.setScale(scale);
      this.darkness.erase(this.eraser, light.x - totalR, light.y - totalR);
    }
  }

  destroy(): void {
    this.darkness.destroy();
    this.eraser.destroy();
  }
}
