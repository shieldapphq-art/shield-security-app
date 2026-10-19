import { useLocalSearchParams } from "expo-router";
import { QuoteFormScreen } from "../../../../components/agency/QuoteFormScreen";

export default function EditQuoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <QuoteFormScreen quoteId={id} />;
}
