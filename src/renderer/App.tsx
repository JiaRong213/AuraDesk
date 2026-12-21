import { useEffect } from 'react';
import type { OverlayRole } from '@shared/types';
import { BackgroundTasksOverlay } from './overlays/BackgroundTasksOverlay';
import { ControlCenterOverlay } from './overlays/ControlCenterOverlay';
import { DesktopDrawerOverlay } from './overlays/DesktopDrawerOverlay';
import { DesktopWidgetsOverlay } from './overlays/DesktopWidgetsOverlay';
import { DockOverlay } from './overlays/DockOverlay';
import { FolderStackOverlay } from './overlays/FolderStackOverlay';
import { SettingsOverlay } from './overlays/SettingsOverlay';
import { TopBarOverlay } from './overlays/TopBarOverlay';
import { WidgetsDrawerOverlay } from './overlays/WidgetsDrawerOverlay';

function getRole(): OverlayRole {
  if (window.desktopApi?.role) return window.desktopApi.role;
  const r = new URLSearchParams(window.location.search).get('role');
  if (
    r === 'topbar' ||
    r === 'dock' ||
    r === 'desktopwidgets' ||
    r === 'controlcenter' ||
    r === 'widgetsdrawer' ||
    r === 'folderstack' ||
    r === 'desktopdrawer' ||
    r === 'backgroundtasks' ||
    r === 'settings'
  ) {
    return r;
  }
  return 'settings';
}

export function App() {
  const role = getRole();

  useEffect(() => {
    // Keep transparent overlay HWND titles empty so Windows DWM can never paint caption text
    document.title = role === 'settings' ? 'AuraDesk 控制台' : '';
  }, [role]);

  switch (role) {
    case 'topbar':
      return <TopBarOverlay />;
    case 'dock':
      return <DockOverlay />;
    case 'desktopwidgets':
      return <DesktopWidgetsOverlay />;
    case 'controlcenter':
      return <ControlCenterOverlay />;
    case 'widgetsdrawer':
      return <WidgetsDrawerOverlay />;
    case 'folderstack':
      return <FolderStackOverlay />;
    case 'desktopdrawer':
      return <DesktopDrawerOverlay />;
    case 'backgroundtasks':
      return <BackgroundTasksOverlay />;
    case 'settings':
    default:
      return <SettingsOverlay />;
  }
}
