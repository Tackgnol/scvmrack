import { ObrOpenTransfer } from "@/components/obr/ObrOpenTransfer";
import { appHistory } from "@/router/history";
import { useCallback, useState } from "react";
import { obrOpenDestination } from "./ObrOpenPage.utils";
import { ObrAuthWrapper } from "./obrAuth.styles";

export function ObrOpenPage() {
  const [target] = useState(() => obrOpenDestination(window.location.search));
  const onOpened = useCallback(async () => {
    if (target) {
      await appHistory.replace(target);
    }
  }, [target]);

  return (
    <ObrAuthWrapper>
      <ObrOpenTransfer canOpen={Boolean(target)} onOpened={onOpened} />
    </ObrAuthWrapper>
  );
}
