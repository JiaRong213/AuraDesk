/// <reference types="vite/client" />
import type { AuraDesktopApi } from '../shared/ipc';

declare global {
  interface Window {
    desktopApi?: AuraDesktopApi;
  }
}
