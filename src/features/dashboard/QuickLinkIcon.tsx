import {
  BookOpen,
  Briefcase,
  Building2,
  CalendarDays,
  Clock3,
  FileText,
  Gift,
  Globe,
  Heart,
  Home,
  LifeBuoy,
  Link2,
  Newspaper,
  Palette,
  ScrollText,
  Shield,
  Shirt,
  Users,
  type LucideIcon,
} from "lucide-react";
import { parseQuickLinkIcon, type QuickLinkIconName } from "@/lib/quick-link-icons";

const ICONS: Record<QuickLinkIconName, LucideIcon> = {
  Gift,
  ScrollText,
  Palette,
  Clock3,
  LifeBuoy,
  CalendarDays,
  Link2,
  FileText,
  BookOpen,
  Users,
  Shield,
  Newspaper,
  Building2,
  Heart,
  Briefcase,
  Globe,
  Shirt,
  Home,
};

export function QuickLinkIcon({ name, className }: { name: string; className?: string }) {
  const parsed = parseQuickLinkIcon(name) ?? "Link2";
  const Icon = ICONS[parsed];
  return <Icon className={className} aria-hidden />;
}
