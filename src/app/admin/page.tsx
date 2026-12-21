import { db } from "@/lib/db";
import { one, type Query } from "@/lib/locale";
import { Problem } from "@/lib/problem";
import { Wordmark } from "@/components/site-shell";
import { BRANCH_ID } from "@/modules/catalog/settings";
import { DAY, localParts, localStart, MINUTE, timeLabel } from "@/modules/booking/time";
import { money } from "@/modules/pricing/pricing";
import { getStaff } from "@/modules/staff/session";
import { login, logout } from "./actions";

function selectedDate(value: string | undefined, today: string) {
  if (!value) return today;
  try {
    localStart(value, "00:00");
    return value;
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    return today;
  }
}

function eventLabel(kind: string) {
  if (kind === "MAINTENANCE") return "Bảo trì";
  if (kind === "HOLD") return "Giữ chỗ";
  return "Đã đặt";
}

export default async function Admin({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const staff = await getStaff();
  if (!staff) return <main className="content page-space narrow">
    <Wordmark href="/vi" />
    <div className="page-heading"><h1>Quản trị Elio</h1></div>
    <form action={login} className="stack-form">
      <label>Tên đăng nhập<input name="username" required autoComplete="username" maxLength={48} /></label>
      <label>Mật khẩu<input name="password" type="password" required autoComplete="current-password" maxLength={128} /></label>
      {query.login === "failed" && <p className="notice" role="alert">Không thể đăng nhập. Hãy kiểm tra thông tin hoặc thử lại sau.</p>}
      <button className="button w-fit">Đăng nhập</button>
    </form>
  </main>;

  if (staff.role === "HOUSEKEEPING") return <main className="content page-space">
    <p className="notice">Tài khoản của bạn chưa có lịch công việc được mở trong bản xem thử.</p>
    <form action={logout}><button className="button">Đăng xuất</button></form>
  </main>;

  const now = new Date();
  const today = localParts(now).date;
  const date = selectedDate(one(query.date), today);
  const from = localStart(date, "00:00");
  const to = new Date(from.valueOf() + DAY);
  const rooms = await db().room.findMany({
    where: { branchId: BRANCH_ID, enabled: true },
    orderBy: { code: "asc" },
    include: { occupancies: {
      where: {
        active: true, startAt: { lt: to }, blockedTo: { gt: from },
        OR: [{ kind: { not: "HOLD" } }, { booking: { holdExpiresAt: { gt: now } } }],
      },
      orderBy: { startAt: "asc" },
      select: {
        id: true, kind: true, startAt: true, endAt: true, blockedTo: true,
        booking: { select: { id: true, guestName: true, amount: true, status: true } },
      },
    } },
  });
  const events = rooms.flatMap((room) => room.occupancies.map((event) => ({ ...event, room: room.code })));
  const gridPosition = (value: Date) => Math.min(1440, Math.max(0, Math.floor((value.valueOf() - from.valueOf()) / MINUTE))) + 1;
  return <main className="content page-space">
    <header className="admin-header">
      <div><p className="eyebrow eyebrow-line">ELIO HOTEL · BẢN XEM THỬ</p><h1>Lịch phòng</h1></div>
      <form action={logout}><button className="button">Đăng xuất</button></form>
    </header>
    <form className="date-filter" action="/admin">
      <label>Ngày hiển thị · GMT+7<input type="date" name="date" defaultValue={date} required /></label>
      <button className="button">Xem lịch</button>
    </form>
    <section className="timeline" aria-label="Lịch theo phòng" tabIndex={0}>
      <div className="timeline-grid">
        <div className="timeline-row"><div /><div className="timeline-hours">
          {Array.from({ length: 12 }, (_, index) => <span key={index}>{String(index * 2).padStart(2, "0")}:00</span>)}
        </div></div>
        {rooms.map((room) => <div className="timeline-row" key={room.id}>
          <strong className="timeline-room">{room.code}</strong>
          <div className="timeline-track">{room.occupancies.flatMap((event) => {
            const start = gridPosition(event.startAt);
            const end = gridPosition(event.endAt);
            const blocked = gridPosition(event.blockedTo);
            return [
              end > start && <a key={event.id} className={"timeline-event " + (event.kind === "HOLD" ? "held" : event.kind === "BOOKING" ? "paid" : "maintenance")}
                style={{ gridColumn: start + " / " + end, gridRow: 1 }} href={"#event-" + event.id}>{eventLabel(event.kind)}</a>,
              blocked > end && <a key={event.id + "-buffer"} className="timeline-event cleaning"
                style={{ gridColumn: end + " / " + blocked, gridRow: 1 }} href={"#event-" + event.id} aria-label={"Đệm dọn phòng " + room.code}>Đệm dọn</a>,
            ];
          })}</div>
        </div>)}
      </div>
    </section>
    <section className="admin-bookings">
      <h2>Chi tiết trong ngày</h2>
      {events.length ? <ul>{events.map((event) => <li key={event.id} id={"event-" + event.id}>
        <strong>{event.room} · {eventLabel(event.kind)}</strong> · {timeLabel(event.startAt, "vi")} → {timeLabel(event.endAt, "vi")}
        {event.booking && <div>{event.booking.guestName} · {money(event.booking.amount, "vi")} · <code>{event.booking.id}</code></div>}
      </li>)}</ul> : <p>Chưa có lượt giữ hoặc đặt trong ngày này.</p>}
    </section>
  </main>;
}
