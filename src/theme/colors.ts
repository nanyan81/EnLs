import { DeArticle } from '../domain/types';

export const COLORS = {
  background: '#F7F8FA',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF1F6',
  textPrimary: '#151923',
  textSecondary: '#5D6679',
  border: '#E2E7F0',
  primary: '#2563EB',
  primaryText: '#FFFFFF',
  accentDe: '#0F172A',
  accentEn: '#1D4ED8',
  der: '#2563EB', // 阳性 der — 蓝
  die: '#DC2626', // 阴性 die — 红
  das: '#16A34A', // 中性 das — 绿
  success: '#16A34A',
  warning: '#D97706',
  danger: '#DC2626',
} as const;

export function getArticleColor(article: DeArticle | null): string {
  if (article === 'der') return COLORS.der;
  if (article === 'die') return COLORS.die;
  if (article === 'das') return COLORS.das;
  return COLORS.textPrimary;
}
