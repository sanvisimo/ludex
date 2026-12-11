import { memo, type JSX } from 'react';
import { Svg, Circle, Path, type SvgProps } from 'react-native-svg';
import { themed, type IconProps } from '@tamagui/helpers-icon';

export const Joystick: (props: IconProps) => JSX.Element = themed(
  memo(function Joystick(props: IconProps) {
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
        <Path
          d="M21 17a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2Z"
          stroke={color}
        />
        <Path d="M6 15v-2" stroke={color} />
        <Path d="M12 15V9" stroke={color} />
        <Circle cx="12" cy="6" r="3" stroke={color} />
      </Svg>
    );
  }),
);
