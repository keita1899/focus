"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";

import { SignOutButton } from "./AuthControls";

function getTodayLabel() {
  const today = new Date();
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][today.getDay()];
  return `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日（${weekday}）`;
}

function getStudyDate() {
  const current = new Date();
  const exam = new Date("2027-12-12T12:00:00");
  const comparisonDate = new Date(current.getFullYear(), current.getMonth(), current.getDate(), 12);
  return {
    value: `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, "0")}-${String(current.getDate()).padStart(2, "0")}`,
    date: `${current.getFullYear()}年${current.getMonth() + 1}月${current.getDate()}日`,
    weekday: ["日", "月", "火", "水", "木", "金", "土"][current.getDay()],
    days: Math.ceil((exam.getTime() - comparisonDate.getTime()) / 86_400_000),
  };
}

export default function AppHeader() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [todayLabel, setTodayLabel] = useState(() => getTodayLabel());
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isStudySettingsOpen, setIsStudySettingsOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [pendingStudyPage, setPendingStudyPage] = useState<string | null>(null);
  const [studyDate, setStudyDate] = useState(getStudyDate);
  const isActivePath = (href: string) => href === "/" ? pathname === "/" : pathname.startsWith(href);
  const routeStudyPage = searchParams.get("page") || "daily";
  const studyPage = pendingStudyPage || routeStudyPage;

  useEffect(() => { setPendingStudyPage(null); }, [routeStudyPage]);
  useEffect(() => { setIsMobileNavOpen(false); }, [pathname, routeStudyPage]);
  useEffect(() => {
    const anticipateStudyNavigation = (event: MouseEvent) => {
      const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>(".studyModeNav a[href^='/study']");
      if (!link) return;
      const target = new URL(link.href, window.location.href);
      setPendingStudyPage(target.searchParams.get("page") || "daily");
      setIsStudySettingsOpen(false);
    };
    document.addEventListener("click", anticipateStudyNavigation, true);
    return () => document.removeEventListener("click", anticipateStudyNavigation, true);
  }, []);

  useEffect(() => {
    let timeoutId: number | null = null;

    const scheduleNextTick = () => {
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 0);

      timeoutId = window.setTimeout(() => {
        setTodayLabel(getTodayLabel());
        scheduleNextTick();
      }, Math.max(0, nextMidnight.getTime() - now.getTime()));
    };

    scheduleNextTick();
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, []);

  useEffect(() => {
    const updateStudyDate = (event: Event) => {
      setStudyDate((event as CustomEvent<{ value: string; date: string; weekday: string; days: number }>).detail);
    };
    window.addEventListener("study-date-change", updateStudyDate);
    return () => window.removeEventListener("study-date-change", updateStudyDate);
  }, []);

  useEffect(() => {
    const goHome = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "h" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      window.location.href = pathname === "/study" ? "/study" : "/";
    };
    window.addEventListener("keydown", goHome);
    return () => window.removeEventListener("keydown", goHome);
  }, [pathname]);

  return (
    <header className={`topbar${isMobileNavOpen ? " mobileNavOpen" : ""}`}>
      {isMobileNavOpen && <button className="mobileNavOverlay" type="button" aria-label="メニューを閉じる" onClick={() => setIsMobileNavOpen(false)} />}
      <button className="mobileNavToggle" type="button" aria-label="メニュー" aria-expanded={isMobileNavOpen} onClick={() => setIsMobileNavOpen((current) => !current)}><span /><span /><span /></button>
      {pathname === "/study" ? <div className="studyModeHeader"><div className="studyHeaderDateControls"><button type="button" onClick={() => window.dispatchEvent(new CustomEvent("study-report-date-move", { detail: -1 }))} aria-label="前の日">‹</button><strong>{studyDate.date}</strong><span>{studyDate.weekday}</span><label className="studyHeaderCalendar" aria-label="日付を選択"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" /></svg><input type="date" value={studyDate.value} onChange={(event) => window.dispatchEvent(new CustomEvent("study-report-date-select", { detail: event.currentTarget.value }))} /></label><button type="button" onClick={() => window.dispatchEvent(new CustomEvent("study-report-date-move", { detail: 1 }))} aria-label="次の日">›</button></div><div className="studyHeaderExam">短答式試験まで <b>{studyDate.days.toLocaleString()}</b> 日</div><nav className="studyModeNav" aria-label="学習モードのナビゲーション"><a className={`navLink homeNavLink${!isStudySettingsOpen && studyPage === "daily" ? " active" : ""}`} href="/study" onClick={() => setIsStudySettingsOpen(false)} aria-label="日報ホーム" title="日報ホーム"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3.5 10 8.5-7 8.5 7v9.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M9.5 21v-6h5v6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg></a><a className={`navLink${!isStudySettingsOpen && studyPage === "units" ? " active" : ""}`} href="/study?page=units" onClick={() => setIsStudySettingsOpen(false)}>単元</a><a className={`navLink${!isStudySettingsOpen && studyPage === "review" ? " active" : ""}`} href="/study?page=review" onClick={() => setIsStudySettingsOpen(false)}>復習</a><a className={`navLink${!isStudySettingsOpen && studyPage === "doubts" ? " active" : ""}`} href="/study?page=doubts" onClick={() => setIsStudySettingsOpen(false)}>疑問点</a><a className={`navLink${!isStudySettingsOpen && studyPage === "problems" ? " active" : ""}`} href="/study?page=problems" onClick={() => setIsStudySettingsOpen(false)}>問題</a><button className={`settingsLink studySettingsButton${isStudySettingsOpen ? " active" : ""}`} type="button" aria-label="設定" title="設定" onClick={() => { setIsStudySettingsOpen(true); window.dispatchEvent(new CustomEvent("open-study-settings")); }}>⚙</button><a className="navLink studyNormalLink" href="/">通常</a></nav></div> : <>
      <div className="headerDateBlock">
        <time className="todayLabel" dateTime={todayLabel}>
          {todayLabel}
        </time>
      </div>
      <div className="topbarLinks">
        <nav className="topbarNav" aria-label="ナビゲーション">
          <a className={`navLink homeNavLink${isActivePath("/") ? " active" : ""}`} href="/" aria-label="ホーム" title="ホーム">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3.5 10 8.5-7 8.5 7v9.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M9.5 21v-6h5v6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>
          </a>
          <a className={`navLink${isActivePath("/notes") ? " active" : ""}`} href="/notes">
            メモ
          </a>
          <a className={`navLink${isActivePath("/lists") ? " active" : ""}`} href="/lists">
            リスト
          </a>
          <a className={`navLink${isActivePath("/travel") ? " active" : ""}`} href="/travel">
            旅行
          </a>
        </nav>
        <div className="accountMenu">
          <button className={`settingsLink${isActivePath("/settings") ? " active" : ""}`} type="button" aria-label="アカウントメニュー" aria-expanded={isAccountMenuOpen} onClick={() => setIsAccountMenuOpen((current) => !current)}>⚙</button>
          {isAccountMenuOpen && <div className="accountMenuPopup">
            <span>{session?.user?.name || session?.user?.email || "ログイン中"}</span>
            <a href="/settings" onClick={() => setIsAccountMenuOpen(false)}>設定</a>
            <SignOutButton />
          </div>}
        </div>
        <a className="navLink studyNavLink" href="/study">学習</a>
      </div>
      </>}
    </header>
  );
}
