import { useLocalSearchParams } from "expo-router";
import { InvoiceFormScreen } from "../../../../components/agency/InvoiceFormScreen";

export default function NewInvoiceScreen() {
  const { quoteId } = useLocalSearchParams<{ quoteId?: string }>();
  return <InvoiceFormScreen fromQuoteId={quoteId} />;
}
