import type { SummaryDetailKey, SummaryMetrics } from '@/hooks/useSummaryMetrics';

export interface SummaryBarProps {
  summaryMetrics: SummaryMetrics;
  activeDetail: SummaryDetailKey | null;
  onPinToggle: (detail: SummaryDetailKey, anchor: HTMLElement) => void;
}
