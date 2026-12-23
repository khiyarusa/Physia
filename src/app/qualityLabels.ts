import type { QualitySetting } from '../config/quality';
import type { TranslationKey } from '../i18n/en';

export function qualityLabelKey(quality: QualitySetting): TranslationKey {
  switch (quality) {
    case 'auto':
      return 'quality.auto';
    case 'potato':
      return 'quality.potato';
    case 'low':
      return 'quality.low';
    case 'medium':
      return 'quality.medium';
    case 'high':
      return 'quality.high';
    case 'ultra':
      return 'quality.ultra';
  }
}
