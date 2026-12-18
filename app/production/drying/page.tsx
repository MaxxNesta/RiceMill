import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { DRYERS, NEXT_SEQ, paddyLots } from "@/lib/production-preview";
import { Hint, MillPage } from "@/components/production-bits";
import { DryingForm } from "@/components/stage-forms";

/** Dryer run log (DRY-): which wet lots went in, and the final moisture and weight. PREVIEW: nothing is saved. */
export default function Drying() {
  const t = useTranslations("mill");
  return (
    <MillPage tab="production">
      <Link href="/production" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("batch.all")}</Link>
      <header className="ml-top">
        <div><h1>{t("dr.title")} <Hint text={`${t("dr.lead")} ${t("previewTitle")}`} /></h1></div>
      </header>
      <DryingForm lots={paddyLots().filter((l) => l.moisture > 14)} dryers={DRYERS} seq={NEXT_SEQ} />
    </MillPage>
  );
}
