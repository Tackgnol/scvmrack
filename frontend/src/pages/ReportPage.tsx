import { PublicReport } from '@/components/organisms/PublicReport/PublicReport';
import { useSearch } from '@tanstack/react-router';

export function ReportPage() {
  const { classId } = useSearch({ from: '/report' });
  return <PublicReport classId={classId} />;
}
