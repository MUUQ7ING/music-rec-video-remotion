import type { SongItem } from '../types';

export type ShadowBoost = 'auto' | 'normal' | 'strong';

export interface HudStyleConfig {
  fontFamily: string;
  indexColor: string;
  indexFontSize: number;
  indexShadow: string;
  reasonColor: string;
  reasonFontSize: number;
  reasonShadow: string;
  barBackground: string;
  barBlurPx: number;
  barSaturatePct: number;
  barBorderColor: string;
  barRadius: number;
  barTextColor: string;
  barTextShadow: string;
  titleFontSize: number;
  showIndex: boolean;
  showReason: boolean;
  showBottomBar: boolean;
  showSpectrum: boolean;
  showProgressBar: boolean;
}

export const DEFAULT_HUD_FONT =
  '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", serif';

export function buildSoftTextShadow(isBright: boolean, boost?: ShadowBoost): string {
  const strong = boost === 'strong' || (boost !== 'normal' && isBright);
  return strong
    ? '0 2px 10px rgba(0, 0, 0, 0.52)'
    : '0 2px 8px rgba(0, 0, 0, 0.38)';
}

export function buildSoftBarTextShadow(isBright: boolean, boost?: ShadowBoost): string {
  const strong = boost === 'strong' || (boost !== 'normal' && isBright);
  return strong
    ? '0 1px 6px rgba(0, 0, 0, 0.44)'
    : '0 1px 5px rgba(0, 0, 0, 0.3)';
}

export function resolveHudStyle(
  song: Pick<SongItem, 'detected_bright' | 'shadow_boost'>,
  overrides?: Partial<HudStyleConfig>,
): HudStyleConfig {
  const boost = song.shadow_boost as ShadowBoost | undefined;
  const isIndexBright = Boolean(song.detected_bright?.index);
  const isReasonBright = Boolean(song.detected_bright?.reason);
  const isBottomBright = Boolean(song.detected_bright?.bottom);
  const strongBottom = boost === 'strong' || (boost !== 'normal' && isBottomBright);

  const base: HudStyleConfig = {
    fontFamily: DEFAULT_HUD_FONT,
    indexColor: '#ffffff',
    indexFontSize: 82,
    indexShadow: buildSoftTextShadow(isIndexBright, boost),
    reasonColor: '#ffffff',
    reasonFontSize: 40,
    reasonShadow: buildSoftTextShadow(isReasonBright, boost),
    barBackground: strongBottom ? 'rgba(18, 22, 30, 0.28)' : 'rgba(20, 24, 34, 0.16)',
    barBlurPx: 28,
    barSaturatePct: 155,
    barBorderColor: 'rgba(255, 255, 255, 0.22)',
    barRadius: 12,
    barTextColor: '#ffffff',
    barTextShadow: buildSoftBarTextShadow(isBottomBright, boost),
    titleFontSize: 44,
    showIndex: true,
    showReason: true,
    showBottomBar: true,
    showSpectrum: true,
    showProgressBar: true,
  };

  return overrides ? { ...base, ...overrides } : base;
}
