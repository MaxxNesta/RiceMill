import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { BAG_KG, RECOVERY_TARGET, dryingOnFloor, freeSources, localNow, openMilling } from "@/lib/mill-batches";
import { Hint, MillPage } from "@/components/production-bits";
import { MillingForm } from "@/components/stage-forms";

/** Milling batch plan (MIL-): a dried batch, or free paddy, booked onto a line; the output form closes it. */
export default async function PlanBatch() {
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, sources, floor, open] = await Promise.all([
    getTranslations("mill"), freeSources(sql, user.companyId, my), dryingOnFloor(user.companyId, my), openMilling(user.companyId, my),
  ]);
  return (
    <MillPage lane="milling">
      <Link href="/production" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("batch.all")}</Link>
      <header className="ml-top">
        <div><h1>{t("plan.title")} <Hint text={t("plan.lead")} /></h1></div>
      </header>
      <MillingForm sources={sources} dried={floor.filter((d) => d.dryKg)} open={open} recovery={RECOVERY_TARGET} bagKg={BAG_KG} now={localNow()} />
    </MillPage>
  );
}
