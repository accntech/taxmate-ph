import * as stylex from "@stylexjs/stylex";

export const dialogBody = stylex.create({
  scrollable: {
    minHeight: "0px",
    flex: "1",
    overflowY: "auto",
    overscrollBehavior: "contain",
  },
  fadeFrame: {
    display: "flex",
    flexDirection: "column",
    minHeight: "0px",
    flex: "1",
  },
});
