import type { FillOutcome, SiteType } from './formhand';
import type { RoundKind } from './round-kinds';
import type { StatusKey } from './status';

export type Id = string;
export type IsoInstant = string; // from Date.prototype.toISOString()
export type LocalDate = string; // 'YYYY-MM-DD', a calendar day in the user's local time
export type Actor = 'me' | 'them';
export interface BaseRecord {
  id: Id;
  createdAt: IsoInstant;
}

export interface Company extends BaseRecord {
  name?: string;
  anyoneHere?: 'checked_nobody';
  isTarget?: boolean;
  /** Missing means unknown. Read it with readApplicationWindow. */
  applicationWindow?: { state: 'closes' | 'reopens'; on: LocalDate };
}
export interface Application extends BaseRecord {
  companyId?: Id;
  title?: string;
  url?: string;
  nextActionDate?: LocalDate;
  nextActor?: Actor;
  resumeDocumentId?: Id;
  coverLetterDocumentId?: Id;
  notes?: string;
  jobId?: Id;
  siteType?: SiteType;
  fillOutcome?: FillOutcome;
  fillNote?: string;
  projectsShown?: string;
  formUrls?: string[];
}
export interface StatusEvent extends BaseRecord {
  applicationId?: Id;
  status?: StatusKey;
  occurredOn?: LocalDate;
  note?: string;
  voidedAt?: IsoInstant;
  /** Set when the event was recorded from an email check. */
  source?: 'email';
}
export interface DocumentRecord extends BaseRecord {
  label?: string;
  fileName?: string;
  sha256?: string;
}

export type AnswerType = 'yes_no' | 'choice' | 'money_range' | 'date' | 'text';
export type AnswerValue =
  | { type: 'yes_no'; value: boolean }
  | { type: 'choice'; value: string }
  | {
      type: 'money_range';
      min?: number;
      max?: number;
      currency?: string;
      period?: 'year' | 'hour';
    }
  | { type: 'date'; value: LocalDate }
  | { type: 'text'; value: string };
export interface AnswerRevision {
  value: AnswerValue;
  replacedAt: IsoInstant;
}
export interface CanonicalAnswer extends BaseRecord {
  key?: string;
  label?: string;
  type?: AnswerType;
  choices?: string[];
  value?: AnswerValue;
  history?: AnswerRevision[];
}

export type CaptureSource = 'jsonld' | 'greenhouse' | 'selection' | 'paste';
export interface Job extends BaseRecord {
  title?: string;
  companyName?: string;
  location?: string;
  url?: string;
  canonicalUrl?: string;
  relCanonical?: string;
  text?: string;
  source?: CaptureSource;
}
export interface Statement extends BaseRecord {
  applicationId?: Id;
  answerKey?: string;
  value?: AnswerValue;
  exception?: boolean;
  source?: 'fill';
  question?: string;
}
export interface Contact extends BaseRecord {
  companyId?: Id;
  name?: string;
  role?: string;
  howKnown?: string;
  notes?: string;
  followUpOn?: LocalDate;
  followUpApplicationId?: Id;
}
export type ContactEventKind =
  'reached_out' | 'replied' | 'referred' | 'followed_up' | 'call_held';
export interface ContactEvent extends BaseRecord {
  contactId?: Id;
  applicationId?: Id;
  kind?: ContactEventKind;
  occurredOn?: LocalDate;
  note?: string;
  voidedAt?: IsoInstant;
}
export interface Task extends BaseRecord {
  title?: string;
  dueOn?: LocalDate;
  doneAt?: IsoInstant;
  applicationId?: Id;
}
export interface ProfileField extends BaseRecord {
  key?: string;
  label?: string;
  value?: string;
}

export interface Round extends BaseRecord {
  applicationId?: Id;
  kind?: RoundKind;
  date?: LocalDate;
  time?: string; // 'HH:MM'
  interviewerIds?: Id[];
  notes?: string;
  debriefAsked?: string;
  debriefWentWell?: string;
  debriefToChange?: string;
  debriefStoriesUsed?: string;
}
export interface Story extends BaseRecord {
  title?: string;
  situation?: string;
  task?: string;
  action?: string;
  result?: string;
  tags?: string[];
}
export interface WeeklyReview extends BaseRecord {
  weekStart?: LocalDate;
  outreachTarget?: number;
  applicationCap?: number;
}

export interface StoreMap {
  companies: Company;
  applications: Application;
  statusEvents: StatusEvent;
  documents: DocumentRecord;
  canonicalAnswers: CanonicalAnswer;
  jobs: Job;
  statements: Statement;
  contacts: Contact;
  contactEvents: ContactEvent;
  tasks: Task;
  profileFields: ProfileField;
  rounds: Round;
  stories: Story;
  weeklyReviews: WeeklyReview;
}
export type StoreName = keyof StoreMap;
export type Snapshot = { [S in StoreName]: StoreMap[S][] };
export interface Deps {
  now(): IsoInstant;
  newId(): Id;
}
export type ReminderKind = 'follow_up' | 'next_action' | 'task' | 'round';
export interface Settings {
  statusLabels?: Partial<Record<StatusKey, string>>;
  noResponseDays?: number;
  reminders?: {
    on?: boolean;
    hour?: number;
    kinds?: Partial<Record<ReminderKind, boolean>>;
  };
}
