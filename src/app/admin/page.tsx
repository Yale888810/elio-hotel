import { one, type Query } from "@/lib/locale";
import { Wordmark } from "@/components/site-shell";
import { StaffCalendar } from "@/components/staff/calendar";
import { OwnerConsole } from "@/components/staff/owner";
import { getStaff } from "@/modules/staff/session";
import { calendar, selectedDate } from "@/modules/operations/calendar";
import { ownerConfig } from "@/modules/operations/config";
import { localPreview } from "@/lib/env";
import { StaffLoginForm } from "@/components/staff/login-form";
import { logout } from "./actions";

export default async function Admin({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const staff = await getStaff();
  if (!staff) return <main className="content page-space account-entry">
    <section className="account-card staff-login">
      <Wordmark href="/vi" />
      <div className="page-heading"><h1>Quản trị Elio</h1><p className="muted">Đăng nhập bằng tài khoản nhân viên để mở lịch và quản lý vận hành.</p></div>
      <StaffLoginForm failed={query.login === "failed"} preview={localPreview()} calendarDate={one(query.date)} />
    </section>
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
