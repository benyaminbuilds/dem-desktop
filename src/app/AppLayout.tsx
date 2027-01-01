import { Outlet } from "react-router";
import { Sidebar } from "@/app/Sidebar";

export function AppLayout() {
  return (
    <div className="flex h-dvh bg-background text-foreground">
      <Sidebar />
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto pb-[calc(4rem+env(safe-area-inset-bottom))] min-[641px]:pb-0">
        <Outlet />
      </main>
    </div>
  );
}
