import {
  BookOpen,
  Briefcase,
  Car,
  Carrot,
  Coffee,
  Film,
  Gift,
  HeartPulse,
  Home,
  Laptop,
  Plane,
  Repeat,
  ShoppingBag,
  Tag,
  TrendingUp,
  Utensils,
  Zap,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  carrot: Carrot,
  car: Car,
  "shopping-bag": ShoppingBag,
  home: Home,
  zap: Zap,
  film: Film,
  "heart-pulse": HeartPulse,
  plane: Plane,
  coffee: Coffee,
  repeat: Repeat,
  "book-open": BookOpen,
  gift: Gift,
  tag: Tag,
  briefcase: Briefcase,
  laptop: Laptop,
  "trending-up": TrendingUp,
};

export const ICON_NAMES = Object.keys(ICONS);

export function CategoryIcon({
  name,
  size = 18,
  strokeWidth = 2,
}: {
  name: string;
  size?: number;
  strokeWidth?: number;
}) {
  const Icon = ICONS[name] ?? Tag;
  return <Icon size={size} strokeWidth={strokeWidth} aria-hidden="true" />;
}
