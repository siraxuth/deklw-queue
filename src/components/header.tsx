"use client";
import Link from "next/link";
import { AudioLines, Moon, Sun, Monitor } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
export function Header({ children }: { children?: React.ReactNode }) {
  const { theme, setTheme } = useTheme();
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex min-h-20 max-w-[1600px] flex-wrap items-center justify-between gap-3 px-5 py-4 md:px-10">
        <Link
          href="/"
          className="flex items-center gap-3"
          aria-label="DEKGP Queue หน้าหลัก"
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <AudioLines className="size-6" />
          </span>
          <span className="text-xl font-bold">
            DEKGP
            <span className="font-normal text-muted-foreground"> / queue</span>
          </span>
        </Link>
        <div className="flex items-center gap-2">
          {children}
          <Button
            variant="outline"
            size="icon"
            aria-label="เปลี่ยนธีม สว่าง มืด หรืออัตโนมัติ"
            title="เปลี่ยนธีม สว่าง / มืด / อัตโนมัติ"
            onClick={() =>
              setTheme(
                theme === "system"
                  ? "light"
                  : theme === "light"
                    ? "dark"
                    : "system",
              )
            }
          >
            <Sun className="theme-sun" />
            <Moon className="theme-moon" />
            <Monitor className="sr-only" />
          </Button>
        </div>
      </div>
    </header>
  );
}
