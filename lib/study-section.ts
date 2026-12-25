const studySections = ["daily", "units", "lectures", "review", "doubts", "problems", "drills", "english", "goals", "reflection"] as const;

export type StudySection = (typeof studySections)[number];

export function getStudySection(page: string | null | undefined): StudySection {
  return studySections.find((section) => section === page) ?? "daily";
}
