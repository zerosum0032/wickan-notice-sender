export type ExchangeId = "okx" | "bybit";
export const CATEGORIES = ["SPOT", "DERIVATIVE", "BSC"] as const;
export type Category = (typeof CATEGORIES)[number];

/** 특정 집계일을 거래소에서 받아왔는지. 행이 없는 날이 "실제 0"인지 판단하는 근거. */
export type Coverage = "ok" | "failed";

export interface Totals {
  vol: number;
  fee: number;
  commission: number;
  dep: number;
}

export interface DailyFact extends Totals {
  date: string;
  uid: string;
}

export interface Member {
  uid: string;
  /** null = 직접 가입자. 응답 필드가 아니라 subAffiliateUid 필터 결과로 판정한다. */
  partnerUid: string | null;
  country: string;
  joinTime: number;
  firstTradeTime: number | null;
  channelName: string;
  rebateRate: number;
  feeTierRank: number;
  kycVerified: boolean;
  kycTime: number | null;
  isCompliant: boolean;
  lifetime: Totals;
}

export interface Partner {
  uid: string;
  level: number;
  country: string;
  joinTime: number;
  commissionRate: number;
  isCompliant: boolean;
  inviteeCnt: number;
  traderCnt: number;
  /** 하부 목록 API의 누적값. 기간 실적이 아니다. */
  lifetime: Totals;
}

export interface CategoryStats {
  vol: number;
  commission: number;
  traders: number;
  firstTraders: number;
}

export interface Summary {
  inviteeCnt: number;
  dep: number;
  byCategory: Record<Category, CategoryStats>;
}

export interface AffiliateLink {
  channelId: string;
  channelName: string;
  joinLink: string;
  kind: "standard" | "co_inviter" | "as_co_inviter";
  inviterRate: number;
  coInviterRate: number | null;
  discountRate: number;
  inviteeCnt: number;
  traderCnt: number;
  totalCommission: number;
  commission24h: number;
  /** 공동 초대자 링크 목록에서만 제공 */
  clickCnt: number | null;
  assessment: "valid" | "not_reach_trade" | "not_reach_invite" | "not_reach_both" | null;
  createdAt: number;
  isDefault: boolean;
  normal: boolean;
}

export interface ApiIssue {
  scope: string;
  code: string;
  message: string;
}

/** 거래소에서 받아 정규화한 결과. 화면은 이 구조만 사용한다. */
export interface Dataset {
  exchange: ExchangeId;
  isDemo: boolean;
  syncedAt: number;
  today: string;
  /** 일별 데이터를 보유한 첫 집계일 */
  historyFrom: string;
  summaryTotal: Summary | null;
  summaryDaily: Record<string, Summary>;
  summaryCoverage: Record<string, Coverage>;
  memberAccess: "ok" | "forbidden" | "failed";
  memberCoverage: Record<string, Coverage>;
  members: Member[];
  partners: Partner[];
  facts: DailyFact[];
  links: AffiliateLink[];
  /** 두 파트너 필터에 동시에 잡힌 UID. 한 곳에만 귀속하고 여기에 기록한다. */
  attributionConflicts: string[];
  issues: ApiIssue[];
  apiCalls: number;
}
