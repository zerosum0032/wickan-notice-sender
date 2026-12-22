import { Activity, Bell, Handshake, LayoutDashboard, Link2, Settings, Target, Users, Wallet } from "lucide-react";

export const NAV = [
  { href: "/", label: "대시보드", icon: LayoutDashboard },
  { href: "/partners", label: "하부 파트너", short: "파트너", icon: Handshake },
  { href: "/members", label: "회원 관리", short: "회원", icon: Users },
  { href: "/settlements", label: "수익·정산", short: "정산", icon: Wallet },
  { href: "/links", label: "링크 성과", icon: Link2 },
  { href: "/goals", label: "목표·자격", icon: Target },
  { href: "/alerts", label: "알림", icon: Bell },
  { href: "/status", label: "데이터 상태", icon: Activity },
  { href: "/settings", label: "설정", icon: Settings },
];
export const isActive = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
