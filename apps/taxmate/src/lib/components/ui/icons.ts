import type { Component } from "svelte";
import type { IconProps } from "@solar-icons/svelte";
import AddCircle from "@solar-icons/svelte/linear/add-circle";
import Trash from "@solar-icons/svelte/linear/trash-bin-trash";
import ChevronDown from "@solar-icons/svelte/linear/alt-arrow-down";
import ChevronRight from "@solar-icons/svelte/linear/alt-arrow-right";
import ChevronLeft from "@solar-icons/svelte/linear/alt-arrow-left";
import ChevronUp from "@solar-icons/svelte/linear/alt-arrow-up";
import Tag from "@solar-icons/svelte/linear/tag";
import CloseCircle from "@solar-icons/svelte/linear/close-circle";
import Search from "@solar-icons/svelte/linear/minimalistic-magnifier";
import Compact from "@solar-icons/svelte/linear/hamburger-menu";
import Comfortable from "@solar-icons/svelte/linear/list";
import Columns from "@solar-icons/svelte/linear/panel-right";
import Filter from "@solar-icons/svelte/linear/filter";
import Layers from "@solar-icons/svelte/linear/layers";
import More from "@solar-icons/svelte/bold/menu-dots";
import MoreOutlined from "@solar-icons/svelte/linear/menu-dots";
import Pencil from "@solar-icons/svelte/linear/pen";
import Archive from "@solar-icons/svelte/linear/archive";
import Folder from "@solar-icons/svelte/linear/folder";
import SquareTopDown from "@solar-icons/svelte/linear/square-top-down";
import Restart from "@solar-icons/svelte/linear/restart";

import Printer from "@solar-icons/svelte/linear/printer";
import Send from "@solar-icons/svelte/linear/plane";

import CheckCircle from "@solar-icons/svelte/linear/check-circle";

export type IconComponent = Component<IconProps>;
export const glyphs = {
  addCircle: AddCircle,
  checkCircle: CheckCircle,
  printer: Printer,
  send: Send,
  trash: Trash,
  chevronDown: ChevronDown,
  chevronRight: ChevronRight,
  chevronLeft: ChevronLeft,
  chevronUp: ChevronUp,
  tag: Tag,
  closeCircle: CloseCircle,
  search: Search,
  rowsCompact: Compact,
  rowsComfortable: Comfortable,
  columns: Columns,
  filter: Filter,
  layers: Layers,
  more: More,
  moreOutlined: MoreOutlined,
  pencil: Pencil,
  archive: Archive,
  refresh: Restart,
  folder: Folder,
  open: SquareTopDown,
};
