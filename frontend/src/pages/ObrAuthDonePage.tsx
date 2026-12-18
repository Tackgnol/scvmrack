import { ObrApproval } from "@/components/obr/ObrApproval";
import { ObrAuthWrapper } from "./obrAuth.styles";

export function ObrAuthDonePage() {
  const handoffId = new URLSearchParams(window.location.search).get(
    "handoffId",
  );

  return (
    <ObrAuthWrapper>
      <ObrApproval key={handoffId} handoffId={handoffId} />
    </ObrAuthWrapper>
  );
}
