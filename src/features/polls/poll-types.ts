export type PollResultsPolicy = "ALWAYS" | "AFTER_VOTE" | "AFTER_CLOSE";
export type PollStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export const POLL_RESULTS_POLICY_LABELS: Record<PollResultsPolicy, string> = {
  ALWAYS: "Vždy (i před hlasováním)",
  AFTER_VOTE: "Po odeslání hlasu",
  AFTER_CLOSE: "Až po uzavření ankety",
};

export type ReaderPollOption = {
  id: string;
  label: string;
  sortOrder: number;
  voteCount?: number;
  percent?: number;
};

export type ReaderPoll = {
  id: string;
  title: string;
  description: string | null;
  status: PollStatus;
  isMultipleChoice: boolean;
  isAnonymous: boolean;
  allowChangeVote: boolean;
  showResultsPolicy: PollResultsPolicy;
  closesAt: string | null;
  publishedAt: string | null;
  updatedAt: string;
  categoryName: string | null;
  categorySlug: string | null;
  articleId: string | null;
  coverMediaId: string | null;
  coverSrc: string | null;
  isClosed: boolean;
  hasVoted: boolean;
  canVote: boolean;
  resultsVisible: boolean;
  selectedOptionIds: string[];
  totalVoters?: number;
  totalVotes?: number;
  options: ReaderPollOption[];
};

export type PollVoterEntry = {
  name: string;
  email: string;
  votedAt: string;
};

export type ManagedPollResults = {
  pollId: string;
  title: string;
  description: string | null;
  status: PollStatus;
  isMultipleChoice: boolean;
  isAnonymous: boolean;
  allowChangeVote: boolean;
  showResultsPolicy: PollResultsPolicy;
  closesAt: string | null;
  isClosed: boolean;
  totalVoters: number;
  totalVotes: number;
  targetAudienceCount: number;
  participationPercent: number;
  options: Array<{
    id: string;
    label: string;
    sortOrder: number;
    voteCount: number;
    percent: number;
    voters?: PollVoterEntry[];
  }>;
};
