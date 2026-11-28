import TrackCenter from "@/components/sites/campus-lost-found/TrackCenter";

export default async function TrackCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <TrackCenter initialCode={decodeURIComponent(code)} />;
}
