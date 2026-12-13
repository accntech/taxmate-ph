import * as stylex from '@stylexjs/stylex';

export const formCommand = stylex.create({
  root: {
    display: "flex",
    minHeight: 0,
    overflowY: {
      default: null,
      "@media (height < 22rem)": "auto"
    },
    flexDirection: "column"
  },
  formPicker: {
    height: "min(75dvh, 44rem)"
  },
  searchHeader: {
    flexShrink: 0,
    borderBottomWidth: "1px",
    borderBottomStyle: "solid",
    borderColor: "var(--border-soft)",
    paddingInline: "0.75rem",
    paddingBlock: {
      default: "0.75rem",
      "@media (height < 22rem)": "0.375rem"
    }
  },
  searchField: {
    position: "relative"
  },
  searchIcon: {
    pointerEvents: "none",
    position: "absolute",
    insetBlock: 0,
    left: "0.75rem",
    display: "flex",
    width: "1.25rem",
    alignItems: "center",
    color: "var(--fg-muted)"
  },
  searchInput: {
    height: "2.75rem",
    borderColor: "transparent",
    backgroundColor: "transparent",
    paddingLeft: "2.5rem",
    paddingRight: "3.5rem",
    boxShadow: "none"
  },
  close: {
    position: "absolute",
    right: "0.75rem",
    top: "50%",
    translate: "0 -50%",
    borderRadius: "0.25rem",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: "var(--border)",
    paddingInline: "0.375rem",
    paddingBlock: "0.125rem",
    fontSize: "11px",
    color: "var(--fg-muted)",
    backgroundColor: {
      default: null,
      ":hover": "var(--bg-hover)"
    }
  },
  resultHeading: {
    display: "flex",
    minWidth: 0,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: "1rem",
    paddingInline: "1.25rem",
    paddingBottom: "0.5rem",
    paddingTop: {
      default: "1rem",
      "@media (height < 22rem)": "0.375rem"
    },
    fontSize: "0.75rem",
    lineHeight: "calc(1 / 0.75)",
    color: "var(--fg-muted)"
  },
  heading: {
    flexShrink: 0,
    fontWeight: 500
  },
  taxpayerHint: { minWidth: 0 },
  taxpayer: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap"
  },
  results: {
    height: {
      default: "10rem",
      "@media (width >= 40rem)": "14rem"
    },
    minHeight: {
      default: 0,
      "@media (height < 22rem)": "6rem"
    },
    maxHeight: "45dvh",
    overflowY: "auto",
    paddingInline: "0.5rem",
    paddingBottom: "0.5rem"
  },
  result: {
    display: "flex",
    width: "100%",
    alignItems: "flex-start",
    gap: "0.75rem",
    borderRadius: "0.375rem",
    paddingInline: "0.75rem",
    paddingBlock: "0.625rem",
    textAlign: "left",
    transitionProperty: "color, background-color, border-color, outline-color, text-decoration-color, fill, stroke",
    transitionTimingFunction: "cubic-bezier(0.4, 0, 0.2, 1)",
    transitionDuration: "150ms",
    backgroundColor: {
      default: null,
      ":hover": "var(--bg-hover)",
      ":is([aria-selected=\"true\"])": "var(--bg-hover)"
    },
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
      ":focus-visible": "-2px"
    },
    outlineColor: {
      default: null,
      ":focus-visible": "var(--accent)"
    },
    cursor: {
      default: null,
      ":disabled": "not-allowed"
    },
    opacity: {
      default: null,
      ":disabled": 0.5
    }
  },
  formResults: {
    flex: 1,
    height: "auto",
    maxHeight: "none",
    overscrollBehaviorY: {
      default: "contain",
      "@media (height < 22rem)": "auto"
    },
    scrollbarGutter: "stable"
  },
  formResult: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@media (width >= 28rem)": "minmax(0, 1fr) auto"
    },
    columnGap: "1rem",
    rowGap: "0.125rem",
    paddingBlock: "0.5rem"
  },
  formPickerOption: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) 1.125rem",
    columnGap: "0.75rem",
    rowGap: "0.125rem",
    paddingBlock: "0.375rem",
    borderWidth: "1px",
    borderStyle: "solid",
    borderColor: {
      default: "transparent",
      ":is([aria-selected=\"true\"])": "color-mix(in oklab, var(--accent) 48%, var(--border))"
    },
    backgroundColor: {
      default: "transparent",
      ":hover": "var(--bg-hover)",
      ":is([aria-selected=\"true\"])": "color-mix(in oklab, var(--accent) 8%, var(--bg-elev))"
    }
  },
  resultBadges: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.375rem",
    gridColumn: "1",
    marginTop: "0.125rem"
  },
  selectionMark: {
    gridColumn: "2",
    gridRow: "1 / span 3",
    alignSelf: "center",
    width: "1.125rem",
    height: "1.125rem",
    color: "var(--accent)"
  },
  resultTitle: {
    fontSize: "0.875rem",
    lineHeight: "calc(1.25 / 0.875)",
    fontWeight: 500
  },
  resultDescription: {
    gridColumn: "1",
    fontSize: "0.75rem",
    lineHeight: 1.4,
    color: "var(--fg-muted)"
  },
  empty: {
    display: "grid",
    minHeight: {
      default: "10rem",
      "@media (width >= 40rem)": "14rem"
    },
    alignContent: "center",
    gap: "0.5rem",
    padding: "1rem",
    textAlign: "center"
  },
  formEmpty: {
    minHeight: "100%"
  },
  hint: {
    fontSize: "0.75rem",
    lineHeight: "calc(1 / 0.75)",
    color: "var(--fg-muted)"
  },
  status: {
    flexShrink: 0,
    paddingInline: "1.25rem",
    paddingBottom: "0.75rem",
    fontSize: "0.75rem",
    lineHeight: "calc(1 / 0.75)",
    color: "var(--danger)"
  },
  footerStatus: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: "0.75rem"
  },
  footerActions: {
    display: "flex",
    flexShrink: 0,
    alignItems: "center",
    gap: "0.75rem"
  },
  navigationHint: {
    display: {
      default: "none",
      "@media (width >= 40rem)": "flex"
    },
    alignItems: "center",
    gap: "0.25rem",
    fontSize: "0.75rem",
    lineHeight: "calc(1 / 0.75)",
    color: "var(--fg-muted)"
  },
  navigationLabel: {
    marginLeft: "0.25rem"
  }
});
