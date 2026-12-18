import type { PublicReportProps } from './PublicReport.models';
import { usePublicReport } from '@/hooks/usePublicReport';
import { ReportForm } from "@/components/organisms/report/ReportForm/ReportForm";
import { APPEAL_ADDRESS } from "@/legal/contact";
import { Lede, Stamp, Title } from "@/theme/gm.styles";
import { Seo } from "@/seo/Seo";
import { Alert, Box, Stack } from "@mui/material";
import { useTranslation } from "react-i18next";

/** Lets anyone report a class without creating an account. */
export function PublicReport({ classId }: PublicReportProps) {
  const { t } = useTranslation();
  const report = usePublicReport();

  return (
    <Box sx={{ maxWidth: 680, mx: "auto", py: { xs: 3, sm: 6 }, px: 2 }}>
      <Seo
        title={t("report.title", "Report a class")}
        description={t("report.description", "Report a class for human review.")}
        path="/report"
      />
      <Stack spacing={3}>
        <Stack spacing={1.5}>
          <Stamp>{t("report.stamp", "Notice & action")}</Stamp>
          <Title component="h1">{t("report.title", "Report a class")}</Title>
          <Lede>
            {t(
              "report.intro",
              "Anyone can report public content. A person reviews every report and will explain the outcome.",
            )}
          </Lede>
        </Stack>
        {report.isSuccess ? (
          <Alert severity="success">
            {t(
              "report.sent",
              "Your report was recorded for human review. You can challenge the outcome at {{appealAddress}}.",
              { appealAddress: APPEAL_ADDRESS },
            )}
          </Alert>
        ) : (
          <ReportForm
            initialClassId={classId}
            pending={report.isPending}
            error={report.error}
            onSubmit={(input) => report.mutate(input)}
          />
        )}
      </Stack>
    </Box>
  );
}
