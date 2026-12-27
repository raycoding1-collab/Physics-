export type QualityName = 'low' | 'medium' | 'high';

/** Everything that may change with quality. Wave parameters are deliberately not here. */
export interface Quality {
  maxPixels: number;      // cap on rendered pixels at full scale
  oceanSegments: number;
  cloudW: number; cloudH: number; cloudSteps: number;
  shadow: number;
  ssrSteps: number;       // 0 turns screen-space reflections off
  rain: number;
  foamMap: number;
  bloom: number;          // blur levels
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { maxPixels: 0.75e6, oceanSegments: 224, cloudW: 768, cloudH: 192, cloudSteps: 24, shadow: 1024, ssrSteps: 0, rain: 2500, foamMap: 256, bloom: 4 },
  medium: { maxPixels: 1.5e6, oceanSegments: 320, cloudW: 1024, cloudH: 256, cloudSteps: 32, shadow: 1536, ssrSteps: 12, rain: 6000, foamMap: 512, bloom: 5 },
  high: { maxPixels: 2.6e6, oceanSegments: 448, cloudW: 1536, cloudH: 384, cloudSteps: 44, shadow: 2048, ssrSteps: 24, rain: 12000, foamMap: 512, bloom: 5 },
};
