import { VisitWorkspace } from "@/components/retailer-visits/VisitWorkspace";

export default async function RetailerVisitDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <VisitWorkspace visitId={id} />;
}
