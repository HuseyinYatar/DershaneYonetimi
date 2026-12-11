import {
  Bell,
  CalendarCheck,
  CalendarClock,
  FileCheck,
  FileText,
  LayoutDashboard,
  ListChecks,
  School,
  MessageCircle,
  ScanLine,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/auth/actor";

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  // Shown in the phone tab bar; the rest go under "Daha fazla".
  tab: boolean;
  // Carries the unread-notification count.
  badge?: boolean;
  // Carries the unread-message count.
  messageBadge?: boolean;
  // Active on sub-routes too (results/:id under Denemeler), not only on the exact path.
  prefix?: boolean;
}

const MESSAGES: NavItem = {
  label: "Mesajlar",
  to: "/messages",
  icon: MessageCircle,
  tab: false,
  prefix: true,
  messageBadge: true,
};

// Menu only; the services decide what a role may actually do. `childId` is the guardian's selected
// child (see useSelectedChildId); a guardian without one gets the notifications only.
export function navForRoles(roles: Role[], userId: string, childId?: string): NavItem[] {
  if (roles.includes("admin") && !roles.includes("student")) {
    return [
      { label: "Kullanıcılar", to: "/users", icon: Users, tab: true, prefix: true },
      { label: "Sınıflar", to: "/classrooms", icon: School, tab: true, prefix: true },
      { label: "Yoklama", to: "/sessions", icon: CalendarCheck, tab: true, prefix: true },
      { label: "Denemeler", to: "/exams", icon: FileText, tab: true, prefix: true },
      { label: "Haftalık program", to: "/schedules", icon: CalendarClock, tab: false },
      { label: "Mazeretler", to: "/excuses", icon: FileCheck, tab: false },
      // An admin who also teaches keeps the teacher overview and the task pages.
      ...(roles.includes("teacher")
        ? [
            { label: "Öğretmen özeti", to: "/overview", icon: LayoutDashboard, tab: false },
            { label: "Görevler", to: "/given-tasks", icon: ListChecks, tab: false, prefix: true },
            MESSAGES,
          ]
        : []),
    ];
  }
  if (roles.includes("teacher") && !roles.includes("student")) {
    return [
      { label: "Özet", to: "/", icon: LayoutDashboard, tab: true },
      { label: "Yoklama", to: "/sessions", icon: CalendarCheck, tab: true, prefix: true },
      { label: "Görevler", to: "/given-tasks", icon: ListChecks, tab: true, prefix: true },
      { label: "Sınıflarım", to: "/classrooms", icon: School, tab: true, prefix: true },
      { label: "Denemeler", to: "/exams", icon: FileText, tab: false, prefix: true },
      MESSAGES,
    ];
  }
  if (roles.includes("guardian") && !roles.includes("student")) {
    const notifications: NavItem = {
      label: "Bildirimler",
      to: childId ? `/notifications?student=${childId}` : "/notifications",
      icon: Bell,
      tab: false,
      badge: true,
    };
    if (!childId)
      return [{ label: "Ana sayfa", to: "/", icon: LayoutDashboard, tab: true }, notifications];
    const child = `/students/${childId}`;
    return [
      { label: "Ana sayfa", to: child, icon: LayoutDashboard, tab: true },
      { label: "Denemeler", to: `${child}/results`, icon: FileText, tab: true, prefix: true },
      { label: "Yoklama", to: `${child}/attendance`, icon: CalendarCheck, tab: true },
      { label: "Mazeretler", to: `${child}/excuses`, icon: FileCheck, tab: true },
      notifications,
    ];
  }
  if (!roles.includes("student")) return [];
  return [
    { label: "Özet", to: `/students/${userId}`, icon: LayoutDashboard, tab: true },
    {
      label: "Denemeler",
      to: `/students/${userId}/results`,
      icon: FileText,
      tab: true,
      prefix: true,
    },
    // Phones open this from "Daha fazla" and from the button on the Denemeler page.
    { label: "Optik yükle", to: "/omr-scan", icon: ScanLine, tab: false },
    { label: "Görevlerim", to: "/tasks", icon: ListChecks, tab: true, prefix: true },
    { label: "Yoklama", to: "/attendance", icon: CalendarCheck, tab: true },
    MESSAGES,
    { label: "Bildirimler", to: "/notifications", icon: Bell, tab: false, badge: true },
  ];
}
