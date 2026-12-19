import { submitPublicReport } from '@/api/reports';
import { useMutation } from '@tanstack/react-query';

// Reporters cannot see the moderation queue, so no visible query needs invalidation.
export function usePublicReport() {
  return useMutation({ mutationFn: submitPublicReport });
}
