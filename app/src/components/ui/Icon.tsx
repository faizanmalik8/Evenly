import { icons, type IconName } from './icons';

type IconProps = {
  name: IconName;
  /** Rendered size in px. Defaults to the icon's own size from Figma. */
  size?: number;
  className?: string;
  /** Give a label only when the icon is the sole content of a control. Otherwise it is decorative. */
  label?: string;
};

export function Icon({ name, size, className, label }: IconProps) {
  const icon: { viewBox: string; d: readonly string[]; evenOdd?: boolean } = icons[name];
  const natural = Number(icon.viewBox.split(' ')[2]);
  const px = size ?? natural;
  return (
    <svg
      width={px}
      height={px}
      viewBox={icon.viewBox}
      fill="currentColor"
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {icon.d.map((d) => (
        <path key={d} d={d} fillRule={icon.evenOdd ? 'evenodd' : undefined} />
      ))}
    </svg>
  );
}

export type { IconName };
