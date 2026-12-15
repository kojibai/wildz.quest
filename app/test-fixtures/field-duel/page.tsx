import { notFound } from "next/navigation";
import { FieldDuelFixture } from "./FieldDuelFixture";

export default function FieldDuelPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <FieldDuelFixture />;
}
