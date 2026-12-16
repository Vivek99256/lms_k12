import { redirect } from "next/navigation";
import { LATEST_VERSION } from "@/lib/docs/docs-types";

export default function DocsRootPage() {
  redirect(`/docs/${LATEST_VERSION.version}`);
}
