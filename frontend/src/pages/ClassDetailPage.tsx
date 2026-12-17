import { ClassDetail } from "@/components/organisms/classes/ClassDetail/ClassDetail";
import { Lede } from "@/theme/gm.styles";
import { useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { isInvalidOptionalId } from "./classRouteId";

export function ClassDetailPage() {
  const { classId } = useParams({ from: "/classes/$classId" });
  const { t } = useTranslation();
  const id = Number(classId);
  if (isInvalidOptionalId(id)) {
    return <Lede>{t("classDetail.notFound", "Class not found.")}</Lede>;
  }
  return <ClassDetail id={id} />;
}
