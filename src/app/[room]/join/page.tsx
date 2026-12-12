import { notFound } from "next/navigation";
import { Room } from "@/components/room";
export default async function Page({
  params,
}: {
  params: Promise<{ room: string }>;
}) {
  const { room } = await params;
  if (!/^[a-f0-9]{12}$/.test(room)) notFound();
  return <Room id={room} join />;
}
