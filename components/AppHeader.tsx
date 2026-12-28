"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";

import { appSaveStatusEvent } from "../lib/app-state-saver";
import { SignOutButton } from "./AuthControls";

function getTodayLabel() {
  const today = new Date();
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][today.getDay()];
  return `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日（${weekday}）`;
}

const studyMainLinks = [
  ["lectures", "講義"], ["units", "単元"], ["review", "復習"], ["drills", "答練"], ["english", "英語対策"],
] as const;
const studyLinkGroups = [
  { label: "計画", links: [["goals", "目標"], ["reflection", "振り返り"]] },
] as const;

export default function AppHeader() {
  const { data: session } = useSession();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [todayLabel, setTodayLabel] = useState(() => getTodayLabel());
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    const showSaveError = ({ detail }: Event & { detail?: { path: string; error: string | null } }) => {
      if (!detail) return;
      const { path, error } = detail;
      setSaveErrors((current) => {
        const next = { ...current };
        if (error) next[path] = error;
        else delete next[path];
        return next;
      });
    };
    window.addEventListener(appSaveStatusEvent, showSaveError);
    return () => window.removeEventListener(appSaveStatusEvent, showSaveError);
  }, []);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [isStudySettingsOpen, setIsStudySettingsOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [openStudyGroup, setOpenStudyGroup] = useState<string | null>(null);
  const studyNavRef = useRef<HTMLElement>(null);
  const [pendingStudyPage, setPendingStudyPage] = useState<string | null>(null);
  const isActivePath = (href: string) => href === "/" ? pathname === "/" : pathname.startsWith(href);
  const routeStudyPage = searchParams.get("page") || "daily";
  const studyPage = pendingStudyPage || routeStudyPage;

  useEffect(() => { setPendingStudyPage(null); }, [routeStudyPage]);
  useEffect(() => {
    setIsMobileNavOpen(false);
    setOpenStudyGroup(null);
  }, [pathname, routeStudyPage]);
  useEffect(() => {
    if (!openStudyGroup) return;
    const closeOutside = (event: PointerEvent) => {
      const group = studyNavRef.current?.querySelector(".studyNavGroup.isOpen");
      if (event.target instanceof Node && !group?.contains(event.target)) setOpenStudyGroup(null);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [openStudyGroup]);
  useEffect(() => {
    const anticipateStudyNavigation = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>(".studyModeNav a[href^='/study']");
      if (!link) return;
      const target = new URL(link.href, window.location.href);
      setPendingStudyPage(target.searchParams.get("page") || "daily");
      setIsStudySettingsOpen(false);
      setOpenStudyGroup(null);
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

  return (<>
    <header className={`topbar${isMobileNavOpen ? " mobileNavOpen" : ""}`}>
      {isMobileNavOpen && <button className="mobileNavOverlay" type="button" aria-label="メニューを閉じる" onClick={() => setIsMobileNavOpen(false)} />}
      <button className="mobileNavToggle" type="button" aria-label="メニュー" aria-expanded={isMobileNavOpen} onClick={() => setIsMobileNavOpen((current) => !current)}><span /><span /><span /></button>
      {pathname === "/study" ? <div className="studyModeHeader">
        <nav className="studyModeNav" ref={studyNavRef} aria-label="学習モードのナビゲーション">
          <a className={`navLink homeNavLink${!isStudySettingsOpen && studyPage === "daily" ? " active" : ""}`} href="/study" aria-label="日報ホーム" title="日報ホーム">
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="m3.5 10 8.5-7 8.5 7v9.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
              <path d="M9.5 21v-6h5v6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            </svg>
          </a>
          {studyMainLinks.map(([page, label]) => <a key={page} className={`navLink${!isStudySettingsOpen && studyPage === page ? " active" : ""}`} href={`/study?page=${page}`}>{label}</a>)}
          {studyLinkGroups.map(({ label, links }, index) => {
            const expanded = openStudyGroup === label;
            const active = !isStudySettingsOpen && links.some(([page]) => studyPage === page);
            const controls = `study-nav-links-${index}`;
            return <div key={label} className={`studyNavGroup${expanded ? " isOpen" : ""}`} onKeyDown={(event) => {
              if (event.key !== "Escape" || !expanded) return;
              event.preventDefault();
              event.currentTarget.querySelector("button")?.focus();
              setOpenStudyGroup(null);
            }}>
              <button className={`navLink${active ? " active" : ""}`} type="button" aria-expanded={expanded} aria-controls={controls}
                onClick={() => setOpenStudyGroup(expanded ? null : label)}>{label}<span aria-hidden="true">▾</span></button>
              <div id={controls} className="studyNavGroupLinks" hidden={!expanded}>
                {links.map(([page, name]) => <a key={page} className={`navLink${!isStudySettingsOpen && studyPage === page ? " active" : ""}`}
                  href={`/study?page=${page}`}>{name}</a>)}
              </div>
            </div>;
          })}
          <button className={`settingsLink studySettingsButton${isStudySettingsOpen ? " active" : ""}`} type="button" aria-label="設定" title="設定"
            onClick={() => { setIsStudySettingsOpen(true); setIsMobileNavOpen(false); window.dispatchEvent(new CustomEvent("open-study-settings")); }}>⚙</button>
          <a className="navLink studyNormalLink" href="/">通常</a>
        </nav>
      </div> : <>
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
    {Object.keys(saveErrors).length > 0 && <aside className="appSaveError" role="alert">
      {Object.values(saveErrors).includes("conflict")
        ? "別のタブで同じデータが更新されたため保存できませんでした。入力内容を控えて、ページを再読み込みしてください。"
        : "変更を保存できませんでした。入力内容を控えて、接続を確認してください。"}
    </aside>}
  </>);
}
