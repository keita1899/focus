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

export default function AppHeader() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [todayLabel, setTodayLabel] = useState(() => getTodayLabel());
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isStudySettingsOpen, setIsStudySettingsOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [pendingStudyPage, setPendingStudyPage] = useState<string | null>(null);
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
      {pathname === "/study" ? <div className="studyModeHeader"><nav className="studyModeNav" aria-label="学習モードのナビゲーション"><a className={`navLink homeNavLink${!isStudySettingsOpen && studyPage === "daily" ? " active" : ""}`} href="/study" onClick={() => setIsStudySettingsOpen(false)} aria-label="日報ホーム" title="日報ホーム"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3.5 10 8.5-7 8.5 7v9.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M9.5 21v-6h5v6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg></a><a className={`navLink${!isStudySettingsOpen && studyPage === "units" ? " active" : ""}`} href="/study?page=units" onClick={() => setIsStudySettingsOpen(false)}>単元</a><a className={`navLink${!isStudySettingsOpen && studyPage === "review" ? " active" : ""}`} href="/study?page=review" onClick={() => setIsStudySettingsOpen(false)}>復習</a><a className={`navLink${!isStudySettingsOpen && studyPage === "doubts" ? " active" : ""}`} href="/study?page=doubts" onClick={() => setIsStudySettingsOpen(false)}>疑問点</a><a className={`navLink${!isStudySettingsOpen && studyPage === "problems" ? " active" : ""}`} href="/study?page=problems" onClick={() => setIsStudySettingsOpen(false)}>問題</a>
        <a className={`navLink${!isStudySettingsOpen && studyPage === "drills" ? " active" : ""}`} href="/study?page=drills" onClick={() => setIsStudySettingsOpen(false)}>答練</a>
        <a className={`navLink${!isStudySettingsOpen && studyPage === "goals" ? " active" : ""}`} href="/study?page=goals" onClick={() => setIsStudySettingsOpen(false)}>目標</a>
        <a className={`navLink${!isStudySettingsOpen && studyPage === "english" ? " active" : ""}`} href="/study?page=english" onClick={() => setIsStudySettingsOpen(false)}>英語対策</a>
        <button className={`settingsLink studySettingsButton${isStudySettingsOpen ? " active" : ""}`} type="button" aria-label="設定" title="設定" onClick={() => { setIsStudySettingsOpen(true); window.dispatchEvent(new CustomEvent("open-study-settings")); }}>⚙</button><a className="navLink studyNormalLink" href="/">通常</a></nav></div> : <>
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
