/**
 * design/tokens.ts  —  GENERATED. Do not edit. Source: design/tokens.json
 * Native / Weather v1.0.0
 *
 * React Native usage:
 *   import { sys, type as typeScale, radius, layout, motion } from '@/design/tokens';
 *   <View style={{ backgroundColor: sys.surface.glass, borderRadius: radius.panel }} />
 *
 * Colour values are theme-independent *tokens*; resolve ref -> appearance at the
 * theme layer (useTheme()), never inline. Sizes are density-independent pt.
 */
export const ref = {
  "light": {
    "canvas": "#F6F6F4",
    "well": "#ECECE9",
    "hairline": "#DCDCD8",
    "ink": "#111113",
    "ink2": "#6E6E73",
    "ink3": "#B4B4B9",
    "tint": "#B4791F",
    "glow": "#F2C97A",
    "mist": "#DCE5EB",
    "haze": "#F7EAD7",
    "dusk": "#F4E2C8",
    "mistMid": "#F3EFE8",
    "cream": "#FFFBF0",
    "ridge": "#AEBDBC",
    "glass": "rgba(255,255,255,0.58)",
    "glassClear": "rgba(255,255,255,0.28)",
    "glassOpaque": "rgba(255,255,255,0.78)",
    "rim": "rgba(255,255,255,0.95)",
    "rimLow": "rgba(255,255,255,0.25)",
    "shadow": "rgba(17,17,19,0.07)",
    "segmentShadow": "rgba(0,0,0,0.08)",
    "error": "#C2452D",
    "success": "#3F7D58",
    "alertBlue": "#3D6F9C",
    "alertYellow": "#B0892A",
    "alertOrange": "#C56A2D",
    "alertRed": "#C2452D",
    "markerRing": "#FFFFFF",
    "lgAccent": "#B4791F",
    "lgSwitchOn": "#B4791F",
    "lgDestructive": "#C2452D",
    "lgLabel": "#111113",
    "lgRegular": "rgba(255,255,255,0.10)",
    "lgClear": "rgba(255,255,255,0.04)",
    "lgSpecular": "rgba(255,255,255,0.72)",
    "lgInnerLift": "rgba(255,255,255,0.06)",
    "lgHighlight": "rgba(180,121,31,0.10)",
    "lgSeparator": "rgba(0,0,0,0.08)",
    "lgTrack": "rgba(118,118,128,0.12)",
    "lgSwitchOff": "rgba(60,60,67,0.298)",
    "lgSliderTrack": "rgba(0,0,0,0.1)",
    "lgPill": "rgba(255,255,255,0.28)",
    "lgThumbShadow": "rgba(0,0,0,0.14)",
    "lgDetail": "rgba(0,0,0,0.60)"
  },
  "dark": {
    "canvas": "#0B0B0D",
    "well": "#2A2A2E",
    "hairline": "#303034",
    "ink": "#F5F5F7",
    "ink2": "#98989F",
    "ink3": "#4A4A50",
    "tint": "#E9B45C",
    "glow": "#F3CB84",
    "mist": "#141A20",
    "haze": "#1C1913",
    "dusk": "#221A12",
    "mistMid": "#101214",
    "cream": "#2A2416",
    "ridge": "#1B2226",
    "glass": "rgba(44,44,48,0.56)",
    "glassClear": "rgba(255,255,255,0.10)",
    "glassOpaque": "rgba(44,44,48,0.70)",
    "rim": "rgba(255,255,255,0.18)",
    "rimLow": "rgba(255,255,255,0.04)",
    "shadow": "rgba(0,0,0,0.40)",
    "segmentShadow": "rgba(0,0,0,0.30)",
    "error": "#E0705A",
    "success": "#6FAF88",
    "alertBlue": "#7BA3C9",
    "alertYellow": "#E0C36A",
    "alertOrange": "#E39A62",
    "alertRed": "#E0705A",
    "markerRing": "#F5F5F7",
    "lgAccent": "#E9B45C",
    "lgSwitchOn": "#E9B45C",
    "lgDestructive": "#E0705A",
    "lgLabel": "#F5F5F7",
    "lgRegular": "rgba(255,255,255,0.06)",
    "lgClear": "rgba(255,255,255,0.03)",
    "lgSpecular": "rgba(255,255,255,0.38)",
    "lgInnerLift": "rgba(255,255,255,0.05)",
    "lgHighlight": "rgba(233,180,92,0.16)",
    "lgSeparator": "rgba(255,255,255,0.08)",
    "lgTrack": "rgba(118,118,128,0.24)",
    "lgSwitchOff": "rgba(235,235,245,0.298)",
    "lgSliderTrack": "rgba(255,255,255,0.1)",
    "lgPill": "rgba(255,255,255,0.12)",
    "lgThumbShadow": "rgba(0,0,0,0.14)",
    "lgDetail": "rgba(255,255,255,0.60)"
  }
} as const;

export const sys = {
  "text": {
    "primary": "ref.ink",
    "secondary": "ref.ink2",
    "tertiary": "ref.ink3",
    "onGlow": "#111113"
  },
  "surface": {
    "canvas": "ref.canvas",
    "glass": "ref.glass",
    "glassClear": "ref.glassClear",
    "glassFallback": "ref.glassOpaque",
    "well": "ref.well"
  },
  "border": {
    "hairline": "ref.hairline",
    "rimTop": "ref.rim",
    "rimBottom": "ref.rimLow"
  },
  "accent": {
    "tint": "ref.tint",
    "glow": "ref.glow",
    "mark": "ref.glow"
  },
  "atmos": {
    "mist": "ref.mist",
    "mistMid": "ref.mistMid",
    "haze": "ref.haze",
    "dusk": "ref.dusk",
    "cream": "ref.cream",
    "ridge": "ref.ridge"
  },
  "semantic": {
    "error": "ref.error",
    "success": "ref.success",
    "alertBlue": "ref.alertBlue",
    "alertYellow": "ref.alertYellow",
    "alertOrange": "ref.alertOrange",
    "alertRed": "ref.alertRed"
  }
} as const;

export const type = {
  "family": {
    "sans": "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"SF Pro Display\", \"PingFang SC\", \"Noto Sans SC\", system-ui, sans-serif",
    "numeric": "-apple-system, BlinkMacSystemFont, \"SF Pro Text\", \"Noto Sans SC\", system-ui, sans-serif"
  },
  "roles": {
    "heroFigure": {
      "size": 96,
      "weight": 500,
      "tracking": -2.4,
      "lineHeight": 1.05,
      "color": "text.primary"
    },
    "heroUnit": {
      "size": 38,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.05,
      "color": "text.secondary"
    },
    "panelFigure": {
      "size": 64,
      "weight": 500,
      "tracking": -1.6,
      "lineHeight": 1.05,
      "color": "text.primary"
    },
    "panelUnit": {
      "size": 26,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.05,
      "color": "text.secondary"
    },
    "tileFigure": {
      "size": 36,
      "weight": 500,
      "tracking": -0.9,
      "lineHeight": 1.05,
      "color": "text.primary"
    },
    "tileUnit": {
      "size": 17,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.05,
      "color": "text.secondary"
    },
    "largeTitle": {
      "size": 28,
      "weight": 600,
      "tracking": -0.3,
      "lineHeight": 1.18,
      "color": "text.primary"
    },
    "keyWord": {
      "size": 24,
      "weight": 500,
      "tracking": -0.3,
      "lineHeight": 1.22,
      "color": "text.primary"
    },
    "statement": {
      "size": 17,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.35,
      "color": "text.primary"
    },
    "eyebrow": {
      "size": 15,
      "weight": 500,
      "tracking": 0.1,
      "lineHeight": 1.28,
      "color": "text.secondary"
    },
    "panelTitle": {
      "size": 16,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.25,
      "color": "text.primary"
    },
    "sectionLabel": {
      "size": 15,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.25,
      "color": "text.secondary"
    },
    "rowTitle": {
      "size": 17,
      "weight": 400,
      "tracking": 0,
      "lineHeight": 1.25,
      "color": "text.primary"
    },
    "rowTitleCurrent": {
      "size": 17,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.25,
      "color": "text.primary"
    },
    "rowValue": {
      "size": 17,
      "weight": 400,
      "tracking": 0,
      "lineHeight": 1.25,
      "color": "text.secondary"
    },
    "rowValueCurrent": {
      "size": 17,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.25,
      "color": "text.primary"
    },
    "note": {
      "size": 15,
      "weight": 400,
      "tracking": 0,
      "lineHeight": 1.35,
      "color": "text.secondary"
    },
    "label": {
      "size": 15,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.25,
      "color": "text.secondary"
    },
    "stampLabel": {
      "size": 13,
      "weight": 400,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.secondary"
    },
    "stampValue": {
      "size": 17,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.primary"
    },
    "callout": {
      "size": 13,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.primary"
    },
    "caption": {
      "size": 12,
      "weight": 400,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.secondary"
    },
    "axis": {
      "size": 12,
      "weight": 400,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.secondary"
    },
    "axisCurrent": {
      "size": 12,
      "weight": 700,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.primary"
    },
    "tabLabel": {
      "size": 10,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.primary"
    },
    "tabLabelSelected": {
      "size": 10,
      "weight": 600,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.primary"
    },
    "segmented": {
      "size": 13,
      "weight": 400,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.primary"
    },
    "segmentedSelected": {
      "size": 13,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.primary"
    },
    "button": {
      "size": 17,
      "weight": 600,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "#111113"
    },
    "chip": {
      "size": 13,
      "weight": 500,
      "tracking": 0,
      "lineHeight": 1.2,
      "color": "text.secondary"
    }
  }
} as const;

export const radius = {
  "progress": 4,
  "ribbon": 8,
  "tile": 24,
  "panel": 26,
  "heroPanel": 28,
  "sheet": 28,
  "capsule": 9999,
  "circle": 9999
} as const;

export const space = {
  "0": 0,
  "1": 2,
  "2": 4,
  "3": 6,
  "4": 8,
  "5": 10,
  "6": 12,
  "7": 14,
  "8": 16,
  "9": 18,
  "10": 20,
  "11": 24,
  "12": 28,
  "13": 32,
  "14": 46,
  "15": 54,
  "16": 62,
  "17": 76,
  "18": 100
} as const;

export const layout = {
  "pageMarginHero": 20,
  "pageMarginList": 16,
  "panelGap": 14,
  "panelGapTight": 12,
  "heroToPanel": 46,
  "heroToPanelTight": 30,
  "panelPadX": 18,
  "panelPadY": 16,
  "rowSingle": 54,
  "rowDouble": 66,
  "rowIconColumn": 30,
  "rowIconSize": 18,
  "rowIconGap": 12,
  "rowSeparatorInset": 60,
  "toolbarCircle": 44,
  "toolbarGlyph": 20,
  "toolbarPillHeight": 44,
  "tabBarHeight": 62,
  "tabBarInsetX": 20,
  "tabBarInsetBottom": 20,
  "tabGlyph": 28,
  "tabDetachedCircle": 62,
  "primaryButtonHeight": 44,
  "lgButtonHeight": 44,
  "lgButtonPadding": 16,
  "lgButtonGap": 6,
  "lgToolbarItem": 44,
  "lgToolbarItemPad": 4,
  "lgTabBarHeight": 62,
  "lgTabIcon": 28,
  "lgSegmentedHeight": 32,
  "lgSegmentedGlassHeight": 48,
  "lgSwitchHeight": 28,
  "lgSwitchWidth": 63,
  "lgSliderHeight": 34,
  "lgSliderTrack": 6,
  "lgOverdrag": 12,
  "lgMenuPadding": 10,
  "lgRowRadiusScale": 0.524,
  "primaryButtonInsetX": 20,
  "primaryButtonInsetBottom": 28,
  "segmentedHeight": 32,
  "segmentedInset": 2,
  "controlMinTarget": 44,
  "scrollBottomInset": 100,
  "contentMaxWidthTablet": 560
} as const;

export const elevation = {
  "glass": "0 10 30 rgba(17,17,19,0.07)",
  "glassCss": "0 10px 30px rgba(17,17,19,0.07)",
  "raisedChip": "0 1 3 rgba(0,0,0,0.08)",
  "raisedChipCss": "0 1px 3px rgba(0,0,0,0.08)",
  "none": "none"
} as const;

export const blur = {
  "panel": 24,
  "chrome": 20,
  "sheet": 30,
  "fallbackAlphaBoost": 0.06,
  "androidMaxRadius": 0
} as const;

export const stroke = {
  "hairline": 0.5,
  "rim": 0.5,
  "chartLine": 2.5,
  "chartLineFuture": 2,
  "chartBaseline": 1,
  "endPoint": 1.5,
  "icon": 2,
  "nowMarkerDot": 12,
  "nowMarkerDisc": 19
} as const;

export const motion = {
  "duration": {
    "instant": 120,
    "fast": 200,
    "base": 300,
    "count": 400,
    "slow": 600,
    "breathe": 2000,
    "weatherSun": 16000,
    "weatherCloud": 60000,
    "weatherTransition": 1200,
    "weatherRain": 1200,
    "weatherDrizzle": 1600,
    "weatherSnow": 8000,
    "weatherWind": 20000,
    "weatherFog": 20000,
    "weatherNight": 20000,
    "tabVelocityMaxAge": 80,
    "tabSceneShift": 250
  },
  "easing": {
    "standard": "cubic-bezier(0.32, 0.72, 0, 1)",
    "spring": "cubic-bezier(0.34, 1.32, 0.64, 1)",
    "out": "cubic-bezier(0.16, 1, 0.3, 1)"
  },
  "panelEnterRise": 8,
  "panelEnterStagger": 40,
  "pressScale": 1.04,
  "pressOpacity": 0.6,
  "pressDisabledOpacity": 0.5,
  "lgPressGrowthRatio": 0.08,
  "lgPressGrowthLimit": 6,
  "lgHeldResponse": 0.3927,
  "lgHeldDamping": 0.6,
  "lgHeldLargeResponse": 0.15,
  "lgHeldLargeDamping": 0.5,
  "lgReleaseResponse": 0.5,
  "lgReleaseDamping": 0.58,
  "lgReleaseLargeResponse": 0.6,
  "lgReleaseLargeDamping": 0.5,
  "lgGlowInResponse": 0.1,
  "lgGlowInDamping": 1,
  "lgGlowOutResponse": 0.5,
  "lgGlowOutDamping": 1,
  "lgLensSizeResponse": 0.27,
  "lgLensSizeDamping": 0.625,
  "lgLensMoveResponse": 0.4488,
  "lgLensMoveDamping": 0.75,
  "lgContrastMs": 300,
  "lgHighlightMs": 160,
  "lgPressedFadeMs": 100,
  "lgReleaseFadeMs": 400,
  "markerBreathScale": 1.08,
  "figureCountUp": 400,
  "tabPillSlide": 250,
  "tabSceneShiftX": 28,
  "tabPillDampingRatio": 0.86,
  "tabPillVelocityScale": 0.12,
  "tabGestureActivation": 8,
  "tabGestureVerticalTolerance": 12
} as const;

export const atmos = {
  "quiet": {
    "topHeight": 330,
    "mistAlpha": 0.9,
    "glowAlpha": 0.34,
    "glowRadius": 250,
    "glowX": "92%",
    "glowY": 85
  },
  "scenic": {
    "topHeight": 580,
    "glowAlpha": 0.55,
    "glowAlphaThird": 0.16,
    "glowX": "80%",
    "glowY": 175,
    "glowRadiusRatio": 0.5,
    "discSize": 30
  },
  "warm": {
    "topHeight": 580,
    "glowAlpha": 0.85,
    "glowAlphaThird": 0.36,
    "glowX": "74%",
    "glowY": 300,
    "glowRadiusRatio": 0.78,
    "discSize": 34
  },
  "ridge": {
    "alphaMin": 0.4,
    "alphaMax": 0.7,
    "fadeWithin": 120
  }
} as const;

export const comp = {
  "panel": {
    "background": "sys.surface.glass",
    "blur": "blur.panel",
    "radius": "radius.panel",
    "rimTop": "border.rimTop",
    "rimBottom": "border.rimBottom",
    "shadow": "elevation.glass",
    "padX": "layout.panelPadX",
    "padY": "layout.panelPadY"
  },
  "panelHero": {
    "background": "sys.surface.glassClear",
    "radius": "radius.heroPanel"
  },
  "tile": {
    "background": "sys.surface.glass",
    "radius": "radius.tile",
    "padX": 18,
    "padY": 16
  },
  "tabBar": {
    "background": "sys.surface.glass",
    "radius": "radius.capsule",
    "height": "layout.tabBarHeight",
    "selectionFill": "sys.surface.well",
    "selectionInset": 4,
    "selectedColor": "ref.lgAccent",
    "unselectedColor": "text.primary"
  },
  "primaryButton": {
    "background": "accent.glow",
    "labelColor": "text.onGlow",
    "radius": "radius.capsule",
    "height": "layout.primaryButtonHeight"
  },
  "chart": {
    "lineTravelled": "accent.tint",
    "lineFuture": "text.tertiary",
    "futureDash": "0.1 6",
    "baseline": "border.hairline",
    "areaFrom": "accent.glow",
    "areaFromAlpha": 0.42,
    "areaToAlpha": 0.04,
    "markerDot": "accent.tint",
    "markerDisc": "#FFFFFF",
    "markerGlow": "accent.glow"
  },
  "row": {
    "iconColor": "text.secondary",
    "iconColorCurrent": "accent.tint",
    "iconColorPast": "text.tertiary",
    "separator": "border.hairline"
  }
} as const;

export type Appearance = 'light' | 'dark';
export type TypeRole = keyof typeof type.roles;
export type RefColour = keyof typeof ref.light;

/** Resolve a `ref` token name for an appearance. */
export function colour(name: RefColour, appearance: Appearance = 'light'): string {
  return ref[appearance][name];
}
