import StudyClient from "../../components/StudyClient";
import { getStudyState } from "../../lib/server-state";

type StudySection = "daily" | "units" | "lectures" | "review" | "doubts" | "problems" | "reflection";

export default async function StudyPage({ searchParams }: { searchParams: Promise<{ page?: string | string[]; date?: string | string[] }> }) {
  const params = await searchParams;
  const page = params.page;
  const requestedPage = Array.isArray(page) ? page[0] : page;
  const requestedDate = Array.isArray(params.date) ? params.date[0] : params.date;
  const initialSection: StudySection = requestedPage === "units" || requestedPage === "lectures" || requestedPage === "review" || requestedPage === "doubts" || requestedPage === "problems" || requestedPage === "reflection" ? requestedPage : "daily";
  return <StudyClient initialValue={await getStudyState()} initialSection={initialSection} initialDate={typeof requestedDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) ? requestedDate : undefined} />;
}
