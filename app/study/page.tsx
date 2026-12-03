import StudyClient from "../../components/StudyClient";
import { getStudyState } from "../../lib/server-state";

type StudySection = "daily" | "units" | "review" | "doubts" | "problems" | "reflection";

export default async function StudyPage({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) {
  const page = (await searchParams).page;
  const requestedPage = Array.isArray(page) ? page[0] : page;
  const initialSection: StudySection = requestedPage === "units" || requestedPage === "review" || requestedPage === "doubts" || requestedPage === "problems" || requestedPage === "reflection" ? requestedPage : "daily";
  return <StudyClient initialValue={await getStudyState()} initialSection={initialSection} />;
}
