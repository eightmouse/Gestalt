export type RecordSection = "system" | "projects" | "games" | "broadcasts" | "logs" | "setup" | "archive";

export type Milestone = {
  label: string;
  progress: number;
  status: string;
};

export type RecordEntry = {
  id: string;
  title: string;
  section: RecordSection;
  type: string;
  status: string;
  started?: string;
  updated: string;
  writtenAt?: string;
  writtenOrder?: number;
  notedAt?: string;
  summary: string;
  banner?: string;
  progress: number;
  priority: number;
  meta: Record<string, string | number | boolean | string[]>;
  milestones: Milestone[];
  body: string;
};
