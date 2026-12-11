import * as stylex from '@stylexjs/stylex';

export const returnErrors = stylex.create({
  list: {
    marginTop: "0.375rem",
    fontSize: "0.875rem",
    listStyleType: "disc",
    display: "grid",
    rowGap: "0.25rem",
    paddingLeft: "1.25rem"
  },
  link: {
    borderRadius: "0.25rem",
    textDecorationLine: "underline",
    textUnderlineOffset: "4px",
    outlineWidth: {
      default: null,
      ":focus-visible": "2px"
    },
    outlineStyle: {
      default: null,
      ":focus-visible": "solid"
    },
    outlineOffset: {
      default: null,
      ":focus-visible": "2px"
    },
    outlineColor: {
      default: null,
      ":focus-visible": "var(--accent)"
    }
  }
});
