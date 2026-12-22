/**
 * OKX Affiliate API 공식 문서에 있는 요청·응답 필드만 옮긴 타입.
 * https://www.okx.com/docs-v5/en/#affiliate-rest-api (2026-12-22 확인)
 * 문서에 없는 필드는 추가하지 않는다. 숫자는 모두 문자열로 온다.
 */
import type { Category } from "@/lib/domain/types";

export type PeriodType = "today" | "this_week" | "this_month" | "last_7d" | "last_30d" | "last_month" | "total" | "custom";

export interface Envelope<T> {
  code: string;
  msg: string;
  data: T[];
  totalPage?: string;
}

export interface SummaryParams {
  periodType?: PeriodType;
  begin?: string;
  end?: string;
}
export interface OkxSummary {
  uTime: string;
  inviteeCnt: string;
  depAmt: string;
  details: {
    commissionCategory: Category;
    firstTraderCnt: string;
    traderCnt: string;
    vol: string;
    commission: string;
  }[];
}

export interface InviteeListParams extends SummaryParams {
  page?: string;
  limit?: string;
  commissionCategory?: Category;
  orderBy?: "cTime" | "depAmt" | "vol" | "fee" | "rebate";
  orderDir?: "asc" | "desc";
  kycStatus?: "unverified" | "verified";
  subAffiliateUid?: string;
  uid?: string;
  joinTimeBegin?: string;
  joinTimeEnd?: string;
}
export interface OkxInvitee {
  uid: string;
  country: string;
  joinTime: string;
  firstTradeTime: string;
  channelName: string;
  rebateRate: string;
  feeTierRank: string;
  kycStatus: "unverified" | "verified";
  kycTime: string;
  depAmt: string;
  totalVol: string;
  totalFee: string;
  totalCommission: string;
  isCompliant: boolean;
}

export interface SubAffiliateParams {
  page?: string;
  limit?: string;
  keyword?: string;
  commissionCategory?: Category;
  orderBy?: "cTime" | "depAmt" | "vol" | "fee" | "rebate";
  orderDir?: "asc" | "desc";
}
export interface OkxSubAffiliate {
  subAffiliateUid: string;
  country: string;
  joinTime: string;
  subAffiliateLevel: string;
  commissionRate: string;
  isCompliant: boolean;
  inviteeCnt: string;
  traderCnt: string;
  depAmt: string;
  totalVol: string;
  totalFee: string;
  totalCommission: string;
}

export interface LinkParams {
  page?: string;
  limit?: string;
  linkType?: "standard" | "co_inviter";
  linkStatus?: "normal" | "abnormal";
}
export interface OkxLink {
  channelId: string;
  channelName: string;
  joinLink: string;
  linkType: "standard" | "co_inviter";
  inviterCommissionRate: string;
  coInviterCommissionRate: string;
  inviteeDiscountRate: string;
  inviteeCnt: string;
  traderCnt: string;
  totalCommission: string;
  commission24h: string;
  cTime: string;
  isDefault: boolean;
  linkStatus: "normal" | "abnormal";
}

export interface OkxCoInviterLink {
  channelId: string;
  channelName: string;
  joinLink: string;
  inviterCommissionRate: string;
  coInviterCommissionRate: string;
  inviteeDiscountRate: string;
  parUserName: string;
  coUserName: string;
  isCompliant: boolean;
  note?: string;
  isDefault: boolean;
  totalCommission: string;
  commission24h: string;
  inviteeCnt: string;
  traderCnt: string;
  clickCnt: string;
  totalFee: string;
  cTime: string;
  channelAssessmentStatus: "valid" | "not_reach_trade" | "not_reach_invite" | "not_reach_both";
  inviterChannelStatus: "valid" | "identity_invalid" | "level_downgraded";
  coInviterChannelStatus: "valid" | "identity_invalid" | "not_reach_assessment" | "identity_invalid_and_not_reach_assessment";
  linkStatus: "normal" | "abnormal";
}

export class OkxApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "OkxApiError";
  }
}

/** 실제 HTTP 클라이언트(5단계)와 가상 클라이언트가 함께 구현하는 인터페이스 */
export interface OkxAffiliateClient {
  performanceSummary(p: SummaryParams): Promise<Envelope<OkxSummary>>;
  inviteeList(p: InviteeListParams): Promise<Envelope<OkxInvitee>>;
  subAffiliateList(p: SubAffiliateParams): Promise<Envelope<OkxSubAffiliate>>;
  linkList(p: LinkParams): Promise<Envelope<OkxLink>>;
  coInviterList(p: Omit<LinkParams, "linkType">): Promise<Envelope<OkxCoInviterLink>>;
}
