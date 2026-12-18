import { notFound } from "next/navigation";
import { DreamFlightFixture } from "@/features/play/DreamFlightFixture";
export default function Page(){
  if(process.env.NODE_ENV!=="development")notFound();
  return <DreamFlightFixture/>;
}
