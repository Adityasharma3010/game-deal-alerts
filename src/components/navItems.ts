export interface NavItem {
  icon: string;
  label: string;
  to: string;
}

export const navItems: NavItem[] = [
  { icon: "◫", label: "Overview", to: "/dashboard" },
  { icon: "▦", label: "My Games", to: "/my-games" },
  { icon: "↗", label: "Price History", to: "/price-history" },
  { icon: "◷", label: "Alert Activity", to: "/alert-activity" },
  { icon: "★", label: "Community", to: "/community" },
  { icon: "⚙", label: "Settings", to: "/settings" },
];
