import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth";
import { customerPaddy, millMasters } from "@/lib/paddy";
import { MillPage, Hint } from "@/components/production-bits";
import { CustomerBoard } from "@/components/customer-board";

/** Customers' paddy held for milling: what each customer brought, what is milled, and the rice and fee still owed. */
export default async function CustomerPaddyPage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const { customer } = await searchParams;
  const user = await requireUser();
  const my = (await getLocale()) === "my";
  const [t, customers, m] = await Promise.all([getTranslations("mill"), customerPaddy(user.companyId, my), millMasters(user.companyId, my)]);
  const bag = (k: keyof typeof m.products) => m.products[k]?.bagKg ?? 0;
  return (
    <MillPage lane="dispatch">
      <header className="ml-top">
        <div>
          <h1>{t("cust.title")} <Hint text={t("cust.lead")} /></h1>
        </div>
        <div className="ml-acts"><Link href="/production/intake?for=customer" className="ml-btn">{t("cust.newIntake")}</Link></div>
      </header>
      <CustomerBoard customers={customers} pick={customer}
        bagKg={{ headA: bag("headA"), headB: bag("headB"), brokenA: bag("brokenA"), brokenB: bag("brokenB"), bran: bag("bran") }} />
    </MillPage>
  );
}
