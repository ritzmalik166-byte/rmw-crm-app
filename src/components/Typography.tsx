import type { ComponentProps } from "react";
import { Text as RNText, TextInput as RNTextInput, StyleSheet, type TextProps, type TextStyle } from "react-native";

/** Plus Jakarta Sans, the web CRM's typeface. Android cannot synthesise weights from one
    family, so each weight is its own loaded font and `fontWeight` picks the file. */
export const fonts = {
  regular: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extrabold: "PlusJakartaSans_800ExtraBold",
};

function familyFor(weight: TextStyle["fontWeight"]) {
  switch (String(weight ?? "400")) {
    case "500":
    case "medium":
      return fonts.medium;
    case "600":
    case "semibold":
      return fonts.semibold;
    case "700":
    case "bold":
      return fonts.bold;
    case "800":
    case "900":
    case "heavy":
    case "black":
      return fonts.extrabold;
    default:
      return fonts.regular;
  }
}

/** Swaps `fontWeight` for the matching font file, unless a screen sets its own family. */
function withFont(style: TextProps["style"]) {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (flat.fontFamily) return style;
  return [style, { fontFamily: familyFor(flat.fontWeight), fontWeight: "normal" as const }];
}

/* React 19 passes `ref` as an ordinary prop, so it reaches the native component through the spread. */
export function Text({ style, ...props }: ComponentProps<typeof RNText>) {
  return <RNText {...props} style={withFont(style)} />;
}

export function TextInput({ style, ...props }: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput {...props} style={withFont(style)} />;
}
