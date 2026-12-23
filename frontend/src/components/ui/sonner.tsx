import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

// The dashboard is dark-only, so the theme is fixed here instead of asking
// next-themes (which was never set up with a provider). The theme tokens are
// RGB triplets, hence the rgb() wrappers.
const Toaster = ({ ...props }: ToasterProps) => (
  <Sonner
    theme="dark"
    className="toaster group"
    icons={{
      success: <CircleCheckIcon className="size-4" />,
      info: <InfoIcon className="size-4" />,
      warning: <TriangleAlertIcon className="size-4" />,
      error: <OctagonXIcon className="size-4" />,
      loading: <Loader2Icon className="size-4 animate-spin" />,
    }}
    toastOptions={{
      classNames: {
        error: '[&_[data-icon]]:text-destructive',
        warning: '[&_[data-icon]]:text-warn',
      },
    }}
    style={
      {
        "--normal-bg": "rgb(var(--popover))",
        "--normal-text": "rgb(var(--popover-foreground))",
        "--normal-border": "rgb(var(--border))",
        "--border-radius": "var(--radius)",
      } as React.CSSProperties
    }
    {...props}
  />
)

export { Toaster }
