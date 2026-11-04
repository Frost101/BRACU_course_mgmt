import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { iconButtonClasses, type ButtonVariant, type IconButtonSize } from './button-styles';

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  label: string;
  icon: ReactNode;
  variant?: ButtonVariant;
  size?: IconButtonSize;
  ref?: Ref<HTMLButtonElement>;
};

export function IconButton({
  label,
  icon,
  variant = 'ghost',
  size = 'md',
  type = 'button',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={iconButtonClasses(variant, size, className)}
      {...rest}
    >
      {icon}
    </button>
  );
}
