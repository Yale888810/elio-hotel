import { one, type Query } from "@/lib/locale";
import { Wordmark } from "@/components/site-shell";
import { StaffCalendar } from "@/components/staff/calendar";
import { OwnerConsole } from "@/components/staff/owner";
import { getStaff } from "@/modules/staff/session";
import { calendar, selectedDate } from "@/modules/operations/calendar";
import { ownerConfig } from "@/modules/operations/config";
import { login, logout } from "./actions";

export default async function Admin({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const staff = await getStaff();
  if (!staff) return <main className="content page-space narrow">
    <Wordmark href="/vi" />
    <div className="page-heading"><h1>Quản trị Elio</h1></div>
    <form action={login} className="stack-form">
      <label>Tên đăng nhập<input name="username" required autoComplete="username" maxLength={48} /></label>
      <label>Mật khẩu<input name="password" type="password" required autoComplete="current-password" maxLength={128} /></label>
      <label>Mã xác thực MFA<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></label>
      {query.login === "failed" && <p className="notice" role="alert">Không thể đăng nhập. Hãy kiểm tra thông tin hoặc thử lại sau.</p>}
      <button className="button w-fit">Đăng nhập</button>
    </form>
  </main>;
  const date = selectedDate(one(query.date));
  const [initial, config] = await Promise.all([calendar(staff, date), staff.role === "OWNER" ? ownerConfig(staff) : null]);
  return <main className="content page-space">
    <header className="admin-header">
      <div><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{staff.role === "HOUSEKEEPING" ? "Công việc buồng phòng" : "Lịch phòng"}</h1></div>
      <form action={logout}><button className="button">Đăng xuất</button></form>
    </header>
    <StaffCalendar initial={initial} />
    {config && <OwnerConsole initial={config} date={date} />}
  </main>;
}
