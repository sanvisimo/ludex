import { memo, type JSX } from 'react';
import { Svg, Path, type SvgProps } from 'react-native-svg';
import { themed, type IconProps } from '@tamagui/helpers-icon';

export const Castle: (props: IconProps) => JSX.Element = themed(
  memo(function Castle(props: IconProps) {
    const {
      color = 'black',
      size = 24,
      ...otherProps
    } = props as SvgProps & {
      color?: string;
      size?: number;
    };
    return (
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        {...otherProps}
      >
        <Path d="M10 5V3" stroke={color} />
        <Path d="M14 5V3" stroke={color} />
        <Path d="M15 21v-3a3 3 0 0 0-6 0v3" stroke={color} />
        <Path d="M18 3v8" stroke={color} />
        <Path d="M18 5H6" stroke={color} />
        <Path d="M22 11H2" stroke={color} />
        <Path d="M22 9v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9" stroke={color} />
        <Path d="M6 3v8" stroke={color} />
      </Svg>
    );
  }),
);
