import { useLocalSearchParams } from "expo-router";
import { InvoiceFormScreen } from "../../../../components/agency/InvoiceFormScreen";

export default function EditInvoiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <InvoiceFormScreen invoiceId={id} />;
}
