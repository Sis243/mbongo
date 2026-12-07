import PublicTollStatus from "../../public-status";
export default async function DemoPayer({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PublicTollStatus token={token} payer />;
}
