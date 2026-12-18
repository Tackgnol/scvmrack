import type { ReactNode } from 'react';

export interface SummaryStatButtonProps {
  label: string;
  children: ReactNode;
  isActive: boolean;
  reacting?: boolean;
  prefersReducedMotion?: boolean;
  onPinToggle: (element: HTMLElement) => void;
}
