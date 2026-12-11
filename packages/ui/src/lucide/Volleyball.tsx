import { memo, type JSX } from 'react';
import { Svg, Circle, Path, type SvgProps } from 'react-native-svg';
import { themed, type IconProps } from '@tamagui/helpers-icon';

export const Volleyball: (props: IconProps) => JSX.Element = themed(
  memo(function Volleyball(props: IconProps) {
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
        <Path d="M11 7a16 16 20 0 1 10.98 4.362" stroke={color} />
        <Path d="M12 12a13 13 0 0 1-8.66 5" stroke={color} />
        <Path d="M16.83 13.634a16 16 0 0 1-9.267 7.328" stroke={color} />
        <Path d="M20.66 17A13 13 0 0 0 12 12a13 13 0 0 1 0-10" stroke={color} />
        <Path d="M8.17 15.366a16 16 0 0 1-1.713-11.69" stroke={color} />
        <Circle cx="12" cy="12" r="10" stroke={color} />
      </Svg>
    );
  }),
);
