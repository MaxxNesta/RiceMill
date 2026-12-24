import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { sql } from "@/lib/db";
import { DRYERS, dryingOnFloor, freeSources, localNow } from "@/lib/mill-batches";
import { Hint, MillPage } from "@/components/production-bits";
import { DryingForm } from "@/components/stage-forms";

/** Dryer log (DRY-): load free paddy into a dryer, then unload it with its final moisture and weight. */
export default async function Drying() {
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, sources, floor] = await Promise.all([
    getTranslations("mill"), freeSources(sql, user.companyId, my), dryingOnFloor(user.companyId, my),
  ]);
  return (
    <MillPage lane="drying">
      <Link href="/production/drying/history" className="ml-back"><ArrowLeft size={14} aria-hidden="true" /> {t("rec.drying")}</Link>
      <header className="ml-top">
        <div><h1>{t("dr.title")} <Hint text={t("dr.lead")} /></h1></div>
      </header>
      <DryingForm sources={sources} floor={floor} dryers={DRYERS} now={localNow()} />
    </MillPage>
  );
}
