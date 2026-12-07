import PublicTollStatus from "../../public-status";
export default async function VerifyTollReceipt({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PublicTollStatus token={token} />;
}
