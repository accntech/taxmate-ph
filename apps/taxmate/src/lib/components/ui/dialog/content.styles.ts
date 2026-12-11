import * as stylex from "@stylexjs/stylex";

export const dialogContent = stylex.create({
  root: {
    position: "relative",
    display: "flex",
    maxHeight: {
      default: "90dvh",
      "@media (width >= 40rem)": "calc(100dvh - 2rem)",
    },
    flexDirection: "column",
  },
  scrollable: {
    overflow: "hidden",
  },
  overflowVisible: {
    overflow: "visible",
  },
  overflowClipped: {
    overflow: "auto",
  },
});
