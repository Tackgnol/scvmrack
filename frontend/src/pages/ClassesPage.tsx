import { ClassAccess } from "@/components/templates/ClassAccess/ClassAccess";
import { MyClasses } from "@/components/templates/MyClasses/MyClasses";
import { Page, Stamp, Title } from "@/theme/gm.styles";
import { Seo } from "@/seo/Seo";
import { useTranslation } from "react-i18next";

export function ClassesPage() {
  const { t } = useTranslation();
  return (
    <>
      <Seo title={t("classes.title", "My classes")} description="Your Custom Classes." path="/gm/classes" noIndex />
      <Page>
        <Stamp>{t("classes.stamp", "Game Master · Classes")}</Stamp>
        <Title component="h1">{t("classes.title", "My classes")}</Title>
        <ClassAccess>
          <MyClasses />
        </ClassAccess>
      </Page>
    </>
  );
}
