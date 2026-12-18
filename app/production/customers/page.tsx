import { useTranslations } from "next-intl";
import { BATCHES, CUSTOMERS, stageLot } from "@/lib/production-preview";
import { MillPage, Hint } from "@/components/production-bits";
import { CustomerBoard, type CustomerRow } from "@/components/customer-board";

/** Customers' paddy held for milling: what each customer is still owed, apart from the mill's own stock. PREVIEW on sample data. */
export default function CustomerPaddy() {
  const t = useTranslations("mill");
  const customers: CustomerRow[] = CUSTOMERS.map((c) => ({
    ...c,
    batches: BATCHES.filter((b) => b.customer === c.name)
      .map((b) => ({ no: b.no, lot: stageLot(b), stage: b.stage, tins: b.tins, variety: b.variety })),
  }));
  return (
    <MillPage tab="customers">
      <header className="ml-top">
        <div>
          <h1>{t("cust.title")} <Hint text={`${t("cust.lead")} ${t("previewTitle")}`} /></h1>
        </div>
      </header>
      <CustomerBoard customers={customers} />
    </MillPage>
  );
}
