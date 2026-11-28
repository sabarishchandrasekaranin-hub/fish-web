import ItemDetail from "@/components/sites/campus-lost-found/ItemDetail";

export default async function ItemPage({ params }: { params: Promise<{ itemId: string }> }) {
  const { itemId } = await params;
  return <ItemDetail itemId={itemId} />;
}
