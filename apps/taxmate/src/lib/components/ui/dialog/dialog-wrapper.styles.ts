import * as stylex from "@stylexjs/stylex";

export const wrapperStyles = stylex.create({
  "sm": {
    "maxWidth": {
      "default": "none",
      "@media (width >= 40rem)": "var(--container-sm)"
    }
  },
  "md": {
    "maxWidth": {
      "default": "none",
      "@media (width >= 40rem)": "var(--container-md)"
    }
  },
  "lg": {
    "maxWidth": {
      "default": "none",
      "@media (width >= 40rem)": "var(--container-lg)"
    }
  },
  "xl": {
    "maxWidth": {
      "default": "none",
      "@media (width >= 40rem)": "var(--container-2xl)"
    }
  },
  "2xl": {
    "maxWidth": {
      "default": "none",
      "@media (width >= 40rem)": "var(--container-3xl)"
    }
  },
  "focus": {
    "--sx-outline-style": {
      "default": null,
      ":focus": "none"
    },
    "outlineStyle": {
      "default": null,
      ":focus": "none"
    },
    "boxShadow": {
      "default": null,
      ":focus-visible": "none"
    }
  },
  "root": {
    "position": "fixed",
    "insetInline": "calc(var(--spacing) * 0)",
    "top": {
      "default": "auto",
      "@media (width >= 40rem)": "0px"
    },
    "bottom": "calc(var(--spacing) * 0)",
    "margin": {
      "default": "0px",
      "@media (width >= 40rem)": "auto"
    },
    "height": {
      "default": "auto",
      "@media (width >= 40rem)": "fit-content"
    },
    "maxHeight": {
      "default": "90dvh",
      "@media (width >= 40rem)": "calc(100dvh - 2rem)"
    },
    "width": {
      "default": "100dvw",
      "@media (width >= 40rem)": "calc(100vw - 2rem)"
    }
  },
  "surface": {
    "borderStyle": "var(--sx-border-style)",
    "borderWidth": "0px",
    "backgroundColor": "transparent",
    "padding": "calc(var(--spacing) * 0)",
    "color": "var(--fg)"
  },
  "panel": {
    "display": "flex",
    "maxHeight": {
      "default": "90dvh",
      "@media (width >= 40rem)": "calc(100dvh - 2rem)"
    },
    "flexDirection": "column",
    "overflow": "hidden"
  },
  "hiddenHeading": {
    "position": "absolute",
    "width": "1px",
    "height": "1px",
    "padding": 0,
    "margin": "-1px",
    "overflow": "hidden",
    "clipPath": "inset(50%)",
    "whiteSpace": "nowrap",
    "borderWidth": 0
  },
  "commandBody": {
    "display": "flex",
    "minHeight": "calc(var(--spacing) * 0)",
    "flexDirection": "column",
    "overflow": "hidden"
  },
  "body": {
    "flex": 1,
    "overflowY": "auto",
    "overscrollBehavior": "contain"
  }
});
