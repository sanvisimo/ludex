import { memo, type JSX } from 'react';
import { Svg, Path, type SvgProps } from 'react-native-svg';
import { themed, type IconProps } from '@tamagui/helpers-icon';

export const Swords: (props: IconProps) => JSX.Element = themed(
  memo(function Swords(props: IconProps) {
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
        <Path d="m13 19 6-6" stroke={color} />
        <Path
          d="M14.5 17.5 3.586 6.586A2 2 0 013 5.172V3h2.172a2 2 0 011.414.586L17.5 14.5"
          stroke={color}
        />
        <Path
          d="m14.828 6.172 2.586-2.586A2 2 0 0118.828 3H21v2.172a2 2 0 01-.586 1.414l-2.586 2.586"
          stroke={color}
        />
        <Path d="m16 16 4 4" stroke={color} />
        <Path d="m19 21 2-2" stroke={color} />
        <Path d="m5 14 4 4" stroke={color} />
        <Path d="m5 21-2-2" stroke={color} />
        <Path d="M7.5 16.5 4 20" stroke={color} />
      </Svg>
    );
  }),
);
