import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-bold">찾는 항목이 없습니다</h1>
      <p className="mt-2 text-muted">주소가 잘못되었거나 목록에서 사라진 회원·파트너입니다.</p>
      <Link href="/" className="mt-5 inline-block text-info hover:underline">
        대시보드로 이동
      </Link>
    </div>
  );
}
