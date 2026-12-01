import {
  Blend, Clock, Download, ExternalLink, FolderOpen, Grid2X2, Image, Keyboard, Link, Link2, List, ListVideo, Maximize, Minimize, MonitorPlay, Moon,
  PanelTop, Pause, Play, Plus, Repeat, RotateCw, Save, ScanLine, Search,
  SlidersHorizontal, Square, Stamp, StepBack, StepForward, Sun, Trash2, Upload, X,
  ZoomIn, ZoomOut,
} from 'lucide-react';

const icons = {
  align: ScanLine,
  blend: Blend,
  clock: Clock,
  close: X,
  download: Download,
  external: ExternalLink,
  'exit-fullscreen': Minimize,
  folder: FolderOpen,
  fullscreen: Maximize,
  grid: Grid2X2,
  image: Image,
  'jump-in': StepBack,
  'jump-out': StepForward,
  layout: PanelTop,
  keyboard: Keyboard,
  link: Link,
  bind: Link2,
  list: List,
  'video-candidates': ListVideo,
  'main-video': MonitorPlay,
  moon: Moon,
  pause: Pause,
  play: Play,
  plus: Plus,
  reload: RotateCw,
  repeat: Repeat,
  save: Save,
  search: Search,
  sliders: SlidersHorizontal,
  stamp: Stamp,
  stop: Square,
  sun: Sun,
  trash: Trash2,
  upload: Upload,
  'zoom-in': ZoomIn,
  'zoom-out': ZoomOut,
};

export type IconName = keyof typeof icons;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  const Glyph = icons[name];
  return <Glyph size={size} strokeWidth={2} aria-hidden="true" />;
}
