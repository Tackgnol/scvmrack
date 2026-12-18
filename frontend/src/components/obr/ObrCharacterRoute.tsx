import { ObrGmView } from "./ObrGmView";
import { ObrPlayerCharacterRoute } from "./ObrPlayerCharacterRoute";
import { ObrUnavailableState } from "./ObrUnavailableState";
import { useObrRole } from "@/hooks/useObrRole";
import { useOwlbear } from "@/obr/owlbear";
import { useTranslation } from "react-i18next";
import { Centered, Spinner } from "./ObrCharacterRoute.styles";

// The OBR panel body. Auth-aware empty state (the detection keys off this
// iframe's OWN partitioned session, never a silent Logto peek), then the real
// CharacterSheet once a character is active.
export function ObrCharacterRoute() {
  const role = useObrRole();
  const { t } = useTranslation();
  const owlbear = useOwlbear();

  if (owlbear.isAvailable === false || !hasObrReference()) {
    return <ObrUnavailableState />;
  }

  if (role === null) {
    return (
      <Centered>
        <Spinner
          aria-label={t("obr.route.checkingRole", "Checking Owlbear role")}
        />
      </Centered>
    );
  }

  if (role === "GM") {
    return <ObrGmView />;
  }

  return <ObrPlayerCharacterRoute />;
}

function hasObrReference(): boolean {
  return new URLSearchParams(window.location.search).has("obrref");
}
