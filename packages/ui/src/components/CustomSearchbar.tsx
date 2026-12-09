import React, { forwardRef, memo, useMemo } from 'react';
import { StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { Searchbar, useTheme } from 'react-native-paper';
import { fontFamilies } from '../theme/typography';

interface CustomSearchbarProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
  /** The magnifier's colour; the muted text tone when left out. */
  iconColor?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}

/** What a ref on the search bar holds: `focus()` brings up the keyboard in it. */
export type CustomSearchbarHandle = React.ComponentRef<typeof Searchbar>;

export const CustomSearchbar = memo(
  forwardRef<CustomSearchbarHandle, CustomSearchbarProps>(function CustomSearchbar(
    { value, onChangeText, placeholder = 'Search...', style, iconColor, onFocus, onBlur },
    ref,
  ) {
    const theme = useTheme();

    // Paper reads the typed text off `onSurfaceVariant` (a muted grey) and the
    // placeholder off `onSurface` (the solid one) — backwards for us, so both
    // are pinned here instead.
    const inputStyle = useMemo(
      () => [styles.input, { color: theme.colors.onSurface }],
      [theme.colors.onSurface],
    );

    const searchbarTheme = useMemo(
      () => ({ colors: { onSurface: theme.colors.onSurfaceVariant } }),
      [theme.colors.onSurfaceVariant],
    );

    return (
      <Searchbar
        ref={ref}
        placeholder={placeholder}
        onChangeText={onChangeText}
        value={value}
        style={[styles.search, style]}
        inputStyle={inputStyle}
        theme={searchbarTheme}
        iconColor={iconColor}
        onFocus={onFocus}
        onBlur={onBlur}
      />
    );
  }),
);

const styles = StyleSheet.create({
  search: {
    borderRadius: 8,
    marginVertical: 8,
    height: 48,
    justifyContent: 'center',
  },
  input: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    minHeight: 0,
  },
});

export default CustomSearchbar;
