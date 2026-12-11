import type { IconComponent } from "../icon/base";
export { isActivePath } from "../types";
export type NavLeaf = {
  label: string;
  href: string;
  icon?: IconComponent;
  selectedIcon?: IconComponent;
};

export type NavParent = {
  label: string;
  icon?: IconComponent;
  selectedIcon?: IconComponent;
  children: NavLeaf[];
};

export type NavigationItem = NavLeaf | NavParent;

export function isParent(item: NavigationItem): item is NavParent {
  return "children" in item;
}
