import { useState } from 'react';
import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp, type LucideIcon } from 'lucide-react';

interface DropdownProps {
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string; count?: number }[];
  onChange: (value: string) => void;
  icon?: LucideIcon;
  variant?: 'filter' | 'sort' | 'compare';
}

// Radix reserves the empty string for clearing a selection.
const EMPTY = '__all__';

export function Dropdown({
  id, label, value, options, onChange, icon: Icon, variant = 'filter',
}: DropdownProps) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  // Content outside a native modal dialog is inert, even when portalled.
  const dialog = trigger?.closest('dialog');

  return (
    <Select.Root value={value || EMPTY} onValueChange={(next) => onChange(next === EMPTY ? '' : next)}>
      <Select.Trigger
        id={id}
        ref={setTrigger}
        aria-label={label}
        className={`picker picker-${variant}`}
        data-filtered={variant === 'filter' && !!value}
      >
        {Icon && <Icon aria-hidden="true" className="size-4 shrink-0 text-muted" />}
        <span className="min-w-0 flex-1 text-left"><Select.Value /></span>
        <Select.Icon asChild><ChevronDown className="size-4 shrink-0 text-muted" /></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={dialog}>
        <Select.Content
          position="popper"
          align={variant === 'sort' ? 'end' : 'start'}
          sideOffset={6}
          collisionPadding={12}
          className="picker-menu"
          aria-label={label}
        >
          <Select.ScrollUpButton className="grid h-6 place-items-center text-muted">
            <ChevronUp size={16} />
          </Select.ScrollUpButton>
          <Select.Viewport className="p-1">
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value || EMPTY}
                textValue={option.label}
                className="picker-option"
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                {option.count !== undefined && (
                  <span aria-hidden="true" className="ml-auto text-xs text-muted tabular-nums">{option.count}</span>
                )}
                <Select.ItemIndicator className="absolute right-3 text-accent">
                  <Check size={16} strokeWidth={2.5} />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
          <Select.ScrollDownButton className="grid h-6 place-items-center text-muted">
            <ChevronDown size={16} />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
