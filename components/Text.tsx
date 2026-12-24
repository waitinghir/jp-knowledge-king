import { StyleSheet, Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps, type TextStyle } from 'react-native';

import { FONT } from '../utils/theme';

// The app's Text: same as React Native's, in the rounded font. Import it instead of
// the one from 'react-native'. The font ships in two weights, one file each, so
// fontWeight picks the file: '900' = Black, anything else = Bold.
function rounded(style: TextProps['style']): TextStyle[] {
  const flat = StyleSheet.flatten(style) ?? {};
  return [flat, { fontFamily: flat.fontWeight === '900' ? FONT.black : FONT.bold, fontWeight: 'normal' }];
}

export function Text({ style, ...rest }: TextProps) {
  return <RNText {...rest} style={rounded(style)} />;
}

export function TextInput({ style, ...rest }: TextInputProps) {
  return <RNTextInput {...rest} style={rounded(style)} />;
}
