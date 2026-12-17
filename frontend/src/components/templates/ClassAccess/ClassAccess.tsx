import { useAuth } from "@/hooks/useAuth";
import { CenterRow, Spinner } from "@/theme/gmLoading.styles";
import { Alert } from "@mui/material";
import { Fragment, useDeferredValue, type PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";

/** Unmount the previous GM's dialogs and editor while useAuth resets the ownership scope. */
export function ClassAccess({ children }: PropsWithChildren) {
  const { t } = useTranslation();
  const { user, isAuthenticated, isLoading } = useAuth();
  const owner = useDeferredValue(user?.id);

  if (isLoading || owner !== user?.id) {
    return <CenterRow><Spinner /></CenterRow>;
  }
  if (!isAuthenticated) {
    return <Alert severity="warning">{t("classes.loginRequired")}</Alert>;
  }
  return <Fragment key={owner}>{children}</Fragment>;
}
