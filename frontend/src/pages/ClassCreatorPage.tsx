import { ClassAccess } from "@/components/templates/ClassAccess/ClassAccess";
import { ClassCreatorVisit } from "@/components/organisms/class-creator/ClassCreatorVisit/ClassCreatorVisit";
import { Page, Stamp, Title } from "@/theme/gm.styles";
import { Seo } from "@/seo/Seo";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { isInvalidOptionalId } from "./classRouteId";

/** `/gm/classes/new` forges a class from blank; `/gm/classes/$classId` edits one of the GM's own. */
export function ClassCreatorPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const onSaved = (savedId: number) => void navigate({ to: '/gm/classes/$classId', params: { classId: String(savedId) }, replace: true });
  const onDiscarded = () => void navigate({ to: '/gm/classes', replace: true });
  const { classId, draftId } = useParams({ strict: false }) as { classId?: string; draftId?: string };
  const id = classId ? Number(classId) : null;
  const draft = draftId ? Number(draftId) : null;

  if (isInvalidOptionalId(id) || isInvalidOptionalId(draft)) {
    return <Page>{t("classDetail.notFound", "Class not found.")}</Page>;
  }

  let title: string;
  let path: string;
  if (draft !== null) {
    title = t("creator.titleResume", "Resume a class");
    path = `/gm/classes/draft/${draft}`;
  } else if (id === null) {
    title = t("creator.titleNew", "Forge a class");
    path = "/gm/classes/new";
  } else {
    title = t("creator.titleEdit", "Edit a class");
    path = `/gm/classes/${id}`;
  }

  return (
    <>
      <Seo
        title={title}
        description="The class creator."
        path={path}
        noIndex
      />
      <Page>
        <Stamp>{t("creator.stamp", "Game Master · Forge")}</Stamp>
        <Title component="h1">
          {title}
        </Title>
        <ClassAccess>
          <ClassCreatorVisit key={path} id={id} draft={draft} onSaved={onSaved} onDiscarded={onDiscarded} />
        </ClassAccess>
      </Page>
    </>
  );
}
