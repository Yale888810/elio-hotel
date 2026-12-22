import { one, type Query } from "@/lib/locale";
import { Wordmark } from "@/components/site-shell";
import { ThemeToggle } from "@/components/theme-toggle";
import { StaffCalendar } from "@/components/staff/calendar";
import { OwnerConsole } from "@/components/staff/owner";
import { getStaff } from "@/modules/staff/session";
import { calendar, selectedDate } from "@/modules/operations/calendar";
import { ownerConfig } from "@/modules/operations/config";
import { mailStatus } from "@/modules/mail/booking-mail";
import { localPreview } from "@/lib/env";
import { StaffLoginForm } from "@/components/staff/login-form";
import { logout } from "./actions";

export default async function Admin({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const staff = await getStaff();
  if (!staff) return <main className="content page-space account-entry">
    <section className="account-card staff-login">
      <div className="staff-login-brand"><Wordmark href="/vi" /><ThemeToggle locale="vi" /></div>
      <div className="page-heading"><h1>Quản trị Elio</h1><p className="muted">Đăng nhập bằng tài khoản nhân viên để mở lịch và quản lý vận hành.</p></div>
      <StaffLoginForm failed={query.login === "failed"} preview={localPreview()} calendarDate={one(query.date)} />
    </section>
  </main>;
  const date = selectedDate(one(query.date));
  const owner = staff.role === "OWNER";
  const [initial, config, mail] = await Promise.all([
    calendar(staff, date), owner ? ownerConfig(staff) : null, owner ? mailStatus() : null,
  ]);
  return <main className="content page-space">
    <header className="admin-header">
      <div><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{owner ? "Quản trị khách sạn" : staff.role === "HOUSEKEEPING" ? "Công việc buồng phòng" : "Lịch phòng"}</h1></div>
      <div className="admin-actions"><ThemeToggle locale="vi" />
        <form action={logout}><button className="button">Đăng xuất</button></form>
      </div>
    </header>
    {mail && <div className="admin-overview">
      <nav aria-label="Thao tác quản trị" className="admin-shortcuts">
        <a href="#admin-calendar" className="button">Lịch và mã nhận phòng</a>
        <a href="#admin-vouchers" className="button admin-quiet">Tạo voucher</a>
        <a href="#admin-payment-review" className="button admin-quiet">Đối soát và báo cáo</a>
      </nav>
      <div className="admin-mail-status">
        <strong>Email giao dịch</strong>
        <span>{mail.mode === "preview" ? "Xem thử cục bộ" : mail.mode === "smtp" ? "Đã cấu hình SMTP" : "Chưa cấu hình gửi email"}</span>
        <span className="muted">{mail.pending} email trong hàng đợi · {mail.retrying} đang chờ thử lại</span>
      </div>
    </div>}
    <section id="admin-calendar" aria-label="Lịch phòng và đơn đặt">
      {owner && <><h2>Lịch phòng</h2><p className="muted">Mở đơn trên lịch để đối soát, xác minh khách và ghi mã PIN đã cài trên khóa.</p></>}
      <StaffCalendar initial={initial} />
    </section>
    {config && <OwnerConsole initial={config} date={date} />}
  </main>;
}
