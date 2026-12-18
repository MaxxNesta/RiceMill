import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { BATCHES, BAG_KG, RECOVERY_TARGET, NEXT_SEQ, paddyLots, stageLot } from "@/lib/production-preview";
import { Hint, MillPage } from "@/components/production-bits";
import { MillingForm } from "@/components/stage-forms";

/** Stages a batch still holds its line in: from weigh-in until its weights are approved. */
const ON_LINE = ["WEIGH_IN", "PADDY_STORE", "DRYING", "READY_TO_MILL", "MILLING", "REVIEW"];

/** Milling batch setup (MIL-): the supervisor picks the dry lots fed into the hopper. PREVIEW: nothing is saved. */
export default function PlanBatch() {
  const t = useTranslations("mill");
  const queues = Object.fromEntries(["A", "B"].map((l) => [l,
    BATCHES.filter((b) => b.line === `Mill ${l}` && ON_LINE.includes(b.stage)).map((b) => ({ no: b.no, lot: stageLot(b), stage: b.stage })),
  ]));
  return (
    <MillPage tab="production">
      <Link href="/production" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("batch.all")}</Link>
      <header className="ml-top">
        <div><h1>{t("plan.title")} <Hint text={`${t("plan.lead")} ${t("previewTitle")}`} /></h1></div>
      </header>
      <MillingForm lots={paddyLots().filter((l) => l.moisture <= 14)} seq={NEXT_SEQ} recovery={RECOVERY_TARGET} bagKg={BAG_KG} queues={queues} />
    </MillPage>
  );
}
