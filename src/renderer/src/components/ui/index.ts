// SmoothUI primitives re-exported under the unified ui/ entry
export {
  default as Avatar,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupOverflow,
  AvatarImage,
  AvatarRoot,
  AvatarStatus,
  type AvatarFallbackProps,
  type AvatarGroupOverflowProps,
  type AvatarGroupProps,
  type AvatarImageProps,
  type AvatarProps,
  type AvatarRootProps,
  type AvatarSize,
  type AvatarStatusProps,
  type AvatarStatusValue
} from '@/components/smoothui/avatar'
export {
  default as Badge,
  StatusDot,
  type BadgeProps,
  type BadgeSize,
  type BadgeVariant,
  type StatusDotProps,
  type StatusDotSize,
  type StatusDotStatus
} from '@/components/smoothui/badge'
export { default as Checkbox, type CheckboxProps } from '@/components/smoothui/checkbox'
export {
  default as Dialog,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  type AlertDialogProps,
  type DialogProps
} from '@/components/smoothui/dialog'
export { default as Input, type InputProps } from '@/components/smoothui/input'
export {
  default as Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressRoot,
  ProgressTrack,
  ProgressValue,
  type ProgressIndicatorProps,
  type ProgressLabelProps,
  type ProgressProps,
  type ProgressRootProps,
  type ProgressSize,
  type ProgressTrackProps,
  type ProgressValueProps
} from '@/components/smoothui/progress'
export { default as Switch, type SwitchProps } from '@/components/smoothui/switch'

// Local UI primitives
export { BiliImage, type BiliImageProps } from './bili-image'
export { Button, buttonVariants, type ButtonProps } from './button'
export { CardCheckbox } from './card-checkbox'
export { DensityToggle } from './density-toggle'
export { PageHeader } from './page-header'
export { Segmented, type SegmentedOption } from './segmented'
export { SplitButton, type SplitButtonOption } from './split-button'
export { EmptyState, Surface } from './surface'
export {
  useGridDensityTransition,
  VIRTUAL_GRID_COMPONENTS,
  VIRTUAL_GRID_DOCK_COMPONENTS,
  VIRTUAL_GRID_INCREASE_VIEWPORT,
  VIRTUAL_LIST_COMPONENTS,
  VIRTUAL_SIDEBAR_COMPONENTS,
  type GridDensityPreset,
  type GridDensityPresets
} from './virtual-grid'
