import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router";
import { useTranslation } from "@/app/i18n";
import { Icon } from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { cn } from "@/lib/utils";
import { FOOT_NAV, MAIN_NAV, type NavItem } from "./nav";

const MOBILE_IDS = new Set(["inbox", "next", "projects", "pomodoro"]);

function MobileLink({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const label = t(item.labelKey);
  return (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      title={label}
      className={({ isActive }) =>
        cn(
          "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md px-0.5 py-1 text-[10px] leading-tight text-muted-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
          isActive && "font-semibold text-foreground",
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon name={item.icon} size={20} className={isActive ? "text-foreground" : undefined} />
          <span className="max-w-full truncate">{label}</span>
        </>
      )}
    </NavLink>
  );
}

function MobileNavigation() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const primary = MAIN_NAV.filter((item) => item.enabled && MOBILE_IDS.has(item.id));
  const more = [...MAIN_NAV, ...FOOT_NAV].filter((item) => item.enabled && !MOBILE_IDS.has(item.id));
  const inMore = more.some((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <nav aria-label={t("navigation.main")} className="fixed inset-x-0 bottom-0 z-40 flex min-h-16 items-stretch border-t border-border bg-background px-1 pb-[env(safe-area-inset-bottom)] min-[641px]:hidden">
        {primary.map((item) => <MobileLink key={item.id} item={item} />)}
        <button
          ref={moreButton}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className={cn(
            "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md px-0.5 py-1 text-[10px] leading-tight text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
            (open || inMore) && "font-semibold text-foreground",
          )}
        >
          <Icon name="maybe" size={20} />
          <span>{t("navigation.more")}</span>
        </button>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/35 min-[641px]:hidden" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-more-title"
            className="max-h-[80dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-card px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 shadow-xl"
          >
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-muted-foreground/40" />
            <h2 id="mobile-more-title" className="mb-3 px-1 text-base font-semibold">{t("navigation.more")}</h2>
            <ul className="grid grid-cols-2 gap-2">
              {more.map((item) => (
                <li key={item.id}>
                  <NavLink
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) => cn(
                      "flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm text-muted-foreground hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isActive && "bg-secondary font-semibold text-foreground",
                    )}
                  >
                    <Icon name={item.icon} />
                    <span>{t(item.labelKey)}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="mt-3 min-h-11 w-full rounded-md bg-secondary px-3 text-sm font-medium"
              onClick={() => { setOpen(false); moreButton.current?.focus(); }}
            >
              {t("common.close", "Close")}
            </button>
          </section>
        </div>
      )}
    </>
  );
}

function NavItemLink({ item }: { item: NavItem }) {
  const { t } = useTranslation();
  const label = t(item.labelKey);
  return (
    <li>
      <NavLink
        to={item.to}
        title={label}
        className={({ isActive }) =>
          cn(
            "flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-muted-foreground outline-none transition-colors",
            "hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring",
            "max-xl:justify-center max-xl:px-0",
            isActive && "bg-secondary font-semibold text-foreground",
          )
        }
      >
        <Icon name={item.icon} />
        <span className="max-xl:sr-only">{label}</span>
      </NavLink>
    </li>
  );
}

export function Sidebar() {
  const { t } = useTranslation();
  return (
    <>
      <nav
      aria-label={t("navigation.main")}
      className="hidden w-16 flex-none flex-col gap-7 border-e border-border px-2 py-6 min-[641px]:flex xl:w-[232px] xl:px-4"
    >
      <div className="flex items-center gap-2.5 px-2 max-xl:justify-center max-xl:px-0">
        <LogoMark />
        <span className="text-lg font-semibold tracking-[0.14em] max-xl:sr-only">
          DEM
        </span>
      </div>

      <ul className="flex flex-col gap-0.5">
        {MAIN_NAV.filter((i) => i.enabled).map((item) => (
          <NavItemLink key={item.id} item={item} />
        ))}
      </ul>

      <ul className="mt-auto flex flex-col gap-0.5">
        {FOOT_NAV.filter((i) => i.enabled).map((item) => (
          <NavItemLink key={item.id} item={item} />
        ))}
      </ul>
      </nav>
      <MobileNavigation />
    </>
  );
}
