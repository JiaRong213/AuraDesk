import path from 'node:path';
import type { MediaAction, RunningWindowInfo, ThemeMode, WindowSnapMode } from '../shared/types';

interface PowerStatus {
  batteryPercent: number | null;
  batteryCharging: boolean;
}

interface ForegroundInfo {
  hwnd: string | null;
  appName: string;
  windowTitle: string;
  exePath: string;
}

const GWL_STYLE = -16;
const GWL_EXSTYLE = -20;
const WS_EX_TOOLWINDOW = 0x00000080;
const WS_EX_APPWINDOW = 0x00040000;
const WS_DISABLED = 0x08000000;
const WS_CAPTION = 0x00c00000;
const WS_THICKFRAME = 0x00040000;
const GW_OWNER = 4;
const DWMWA_CLOAKED = 14;
const DWMWA_WINDOW_CORNER_PREFERENCE = 33;
const DWMWCP_ROUND = 2;
const PROCESS_TERMINATE = 0x0001;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const SW_HIDE = 0;
const SW_MAXIMIZE = 3;
const SW_SHOW = 5;
const SW_MINIMIZE = 6;
const SW_RESTORE = 9;
const WM_CLOSE = 0x0010;
const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOZORDER = 0x0004;
const SWP_NOACTIVATE = 0x0010;
const SWP_FRAMECHANGED = 0x0020;
const HWND_BOTTOM = 1n;
const ABM_NEW = 0;
const ABM_REMOVE = 1;
const ABM_QUERYPOS = 2;
const ABM_SETPOS = 3;
const ABE_TOP = 1;
const WM_APP_APPBAR = 0x8001;
const QUNS_RUNNING_D3D_FULL_SCREEN = 3;
const SPI_GETDESKWALLPAPER = 0x0073;
const VK_LWIN = 0x5b;
const VK_A = 0x41;
const VK_D = 0x44;
const VK_S = 0x53;
const VK_MENU = 0x12;
const WM_GETICON = 0x007f;
const ICON_BIG = 1n;
const ICON_SMALL2 = 2n;
const GCLP_HICON = -14;
const SMTO_ABORTIFHUNG = 0x0002;
const VK_MEDIA_NEXT_TRACK = 0xb0;
const VK_MEDIA_PREV_TRACK = 0xb1;
const VK_MEDIA_PLAY_PAUSE = 0xb3;
const KEYEVENTF_KEYUP = 0x0002;

// Windows AccentPolicy constants for SetWindowCompositionAttribute
const WCA_ACCENT_POLICY = 19;
const ACCENT_DISABLED = 0;
const ACCENT_ENABLE_ACRYLICBLURBEHIND = 4;
const WDA_NONE = 0x00000000;
const WDA_EXCLUDEFROMCAPTURE = 0x00000011;
const SRCCOPY = 0x00cc0020;
const HALFTONE = 4;

const IGNORED_CLASSES = new Set([
  'Progman',
  'WorkerW',
  'Shell_TrayWnd',
  'Shell_SecondaryTrayWnd',
  'Shell_InputSwitchTopLevelWindow',
  'DV2ControlHost',
  'MsgrIMEWindowClass',
  'SysShadow',
  'Button',
  'Windows.UI.Core.CoreWindow',
  'EdgeUiInputTopWndClass',
  'DummyDWMListenerWindow',
]);

const IGNORED_EXE_BASENAMES = new Set([
  'shellexperiencehost.exe',
  'searchhost.exe',
  'startmenuexperiencehost.exe',
  'textinputhost.exe',
  'lockapp.exe',
  'systemsettingsbroker.exe',
  'applicationframehost.exe',
]);

const FRIENDLY_NAMES: Record<string, string> = {
  'explorer.exe': '文件资源管理器',
  'msedge.exe': 'Microsoft Edge',
  'chrome.exe': 'Google Chrome',
  'firefox.exe': 'Firefox',
  'code.exe': 'VS Code',
  'notepad.exe': '记事本',
  'windowsterminal.exe': '终端',
  'powershell.exe': 'PowerShell',
  'pwsh.exe': 'PowerShell',
  'cmd.exe': '命令提示符',
  'wechat.exe': '微信',
  'weixin.exe': '微信',
  'qq.exe': 'QQ',
  'dingtalk.exe': '钉钉',
  'feishu.exe': '飞书',
  'taskmgr.exe': '任务管理器',
  'mspaint.exe': '画图',
  'calc.exe': '计算器',
  'spotify.exe': 'Spotify',
  'cloudmusic.exe': '网易云音乐',
  'steam.exe': 'Steam',
  'antigravity.exe': 'Antigravity',
  'douyin.exe': '抖音',
  'doubao.exe': '豆包',
  'wps.exe': 'WPS Office',
  'et.exe': 'WPS 表格',
  'wpp.exe': 'WPS 演示',
  'zerror.exe': 'ZError',
  'oopz.exe': 'Oopz',
  'ocs desktop.exe': 'OCS 桌面版',
  'bilibili.exe': '哔哩哔哩',
  'qqmusic.exe': 'QQ 音乐',
  'kugou.exe': '酷狗音乐',
  'obsidian.exe': 'Obsidian',
  'notion.exe': 'Notion',
  'omofun.exe': 'OmoFun',
  'magpie.exe': 'Magpie',
  'wallpaper64.exe': 'Wallpaper Engine',
  'wallpaper32.exe': 'Wallpaper Engine',
  'clash-verge.exe': 'Clash Verge',
  'flclash.exe': 'FlClash',
  'lghub_agent.exe': 'Logitech G HUB',
  'lghub.exe': 'Logitech G HUB',
  'radeonsoftware.exe': 'AMD Software',
  'nvidia overlay.exe': 'NVIDIA Overlay',
  '5eclient.exe': '5E 对战平台',
  '5earena.exe': '5E 对战平台',
  'riotclientservices.exe': 'Riot Client',
};

const BG_IGNORED_BASENAMES = new Set([
  'auradesk.exe',
  'crashpad_handler.exe',
  'crashreporter.exe',
  'promecefpluginhost.exe',
  'wpscloudsvr.exe',
  'wechatappex.exe',
  'douyin_tray.exe',
  'nvcontainer.exe',
  'nvsphelper64.exe',
  'amdrsserv.exe',
  'amdow.exe',
  'asusosd.exe',
  'rogkbplugin.exe',
  'acpowernotification.exe',
  'armourycrate.usersessionhelper.exe',
  'armouryswagent.exe',
  'armourysocketserver.exe',
  'ashotplugctrl.exe',
  'asmonitorcontrol.exe',
  'asussmartdisplaycontrol.exe',
  'onedrive.sync.service.exe',
  'msedgewebview2.exe',
  'elevationsvc.exe',
  'updater.exe',
  'googlecrashhandler.exe',
  'googlecrashhandler64.exe',
  'rtkuwp.exe',
  'lghub_system_tray.exe',
  'amdrssrcext.exe',
]);

export interface RawBackgroundProcess {
  exePath: string;
  name: string;
  pids: number[];
  memoryMb: number;
  hasVisibleWindow: boolean;
  primaryHwnd: string | null;
  windowTitle: string;
  allHwnds: string[];
}

export function friendlyAppName(exePath: string, fallbackTitle?: string): string {
  const base = path.basename(exePath).toLowerCase();
  if (FRIENDLY_NAMES[base]) {
    return FRIENDLY_NAMES[base];
  }
  const stem = path.basename(exePath, path.extname(exePath));
  if (stem) {
    return stem.charAt(0).toUpperCase() + stem.slice(1);
  }
  return fallbackTitle || '应用';
}

interface Win32Bindings {
  koffi: typeof import('koffi');
  EnumWindows: (cb: unknown, lParam: number) => number;
  EnumWindowsProc: unknown;
  IsWindowVisible: (hwnd: bigint) => number;
  IsIconic: (hwnd: bigint) => number;
  GetWindowLongW: (hwnd: bigint, idx: number) => number;
  GetWindow: (hwnd: bigint, cmd: number) => bigint;
  GetWindowTextLengthW: (hwnd: bigint) => number;
  GetWindowTextW: (hwnd: bigint, buf: Uint16Array, maxCount: number) => number;
  GetClassNameW: (hwnd: bigint, buf: Uint16Array, maxCount: number) => number;
  GetWindowRect: (hwnd: bigint, rect: Int32Array) => number;
  GetWindowThreadProcessId: (hwnd: bigint, pidOut: Uint32Array) => number;
  GetForegroundWindow: () => bigint;
  SetForegroundWindow: (hwnd: bigint) => number;
  BringWindowToTop: (hwnd: bigint) => number;
  ShowWindow: (hwnd: bigint, cmd: number) => number;
  PostMessageW: (hwnd: bigint, msg: number, wParam: bigint, lParam: bigint) => number;
  FindWindowW: (cls: string | null, title: string | null) => bigint;
  SetWindowPos: (
    hwnd: bigint,
    after: bigint,
    x: number,
    y: number,
    cx: number,
    cy: number,
    flags: number
  ) => number;
  SystemParametersInfoWGetStr: (
    action: number,
    uiParam: number,
    pvParam: Uint16Array,
    fWinIni: number
  ) => number;
  LockWorkStation: () => number;
  keybd_event: (vk: number, scan: number, flags: number, extra: bigint) => void;
  SetWindowCompositionAttribute: ((hwnd: bigint, data: unknown) => number) | null;
  DwmGetWindowAttribute: (hwnd: bigint, attr: number, out: Uint32Array, size: number) => number;
  DwmSetWindowAttribute: (hwnd: bigint, attr: number, val: Uint32Array, size: number) => number;
  OpenProcess: (access: number, inherit: number, pid: number) => bigint;
  QueryFullProcessImageNameW: (
    handle: bigint,
    flags: number,
    buf: Uint16Array,
    sizeInOut: Uint32Array
  ) => number;
  CloseHandle: (handle: bigint) => number;
  GetSystemPowerStatus: (out: Record<string, number>) => number;
  SendMessageTimeoutW: (
    hwnd: bigint,
    msg: number,
    wParam: bigint,
    lParam: bigint,
    flags: number,
    timeout: number,
    resultOut: bigint[]
  ) => number;
  GetClassLongPtrW: (hwnd: bigint, index: number) => bigint;
  PrivateExtractIconsW: (
    fileName: string,
    iconIndex: number,
    cxIcon: number,
    cyIcon: number,
    phicon: bigint[],
    piconid: number[],
    nIcons: number,
    flags: number
  ) => number;
  GetIconInfo: (hicon: bigint, out: Record<string, number | bigint>) => number;
  DestroyIcon: (hicon: bigint) => number;
  GetDC: (hwnd: bigint) => bigint;
  ReleaseDC: (hwnd: bigint, hdc: bigint) => number;
  GetObjectW: (handle: bigint, count: number, out: Record<string, number | bigint>) => number;
  GetDIBits: (
    hdc: bigint,
    hbm: bigint,
    start: number,
    lines: number,
    bits: Uint8Array,
    bi: Record<string, number>,
    usage: number
  ) => number;
  DeleteObject: (handle: bigint) => number;
  SetWindowDisplayAffinity: (hwnd: bigint, dwAffinity: number) => number;
  CreateCompatibleDC: (hdc: bigint) => bigint;
  CreateCompatibleBitmap: (hdc: bigint, w: number, h: number) => bigint;
  SelectObject: (hdc: bigint, obj: bigint) => bigint;
  SetStretchBltMode: (hdc: bigint, mode: number) => number;
  SetBrushOrgEx: (hdc: bigint, x: number, y: number, pt: bigint) => number;
  StretchBlt: (
    dst: bigint,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    src: bigint,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    rop: number
  ) => number;
  DeleteDC: (hdc: bigint) => number;
  TerminateProcess: (handle: bigint, exitCode: number) => number;
  GetProcessMemoryInfo: (
    handle: bigint,
    pmc: Record<string, number | bigint>,
    cb: number
  ) => number;
  SHAppBarMessage: (dwMessage: number, data: Record<string, unknown>) => bigint;
  SHQueryUserNotificationState: ((stateOut: Uint32Array) => number) | null;
  bitmapStructSize: number;
  pmcStructSize: number;
  appBarDataSize: number;
}

interface CaptureSlot {
  memDC: bigint;
  hbm: bigint;
  oldObj: bigint;
  w: number;
  h: number;
  buf: Buffer;
}

export interface FullscreenDetection {
  fullscreen: boolean;
  hwnd: string | null;
  shiftedBorderless: boolean;
}

function bufferToHwnd(buf: Buffer): bigint {
  if (buf.length >= 8) return buf.readBigUInt64LE(0);
  return BigInt(buf.readUInt32LE(0));
}

class Win32Bridge {
  private bindings: Win32Bindings | null = null;
  private taskbarHiddenByUs = false;
  private topAppBarHwnd: bigint = 0n;
  private readonly captureSlots = new Map<string, CaptureSlot>();

  constructor() {
    if (process.platform !== 'win32') return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const koffi = require('koffi') as typeof import('koffi');
      const user32 = koffi.load('user32.dll');
      const kernel32 = koffi.load('kernel32.dll');
      const dwmapi = koffi.load('dwmapi.dll');
      const gdi32 = koffi.load('gdi32.dll');
      const psapi = koffi.load('psapi.dll');
      const shell32 = koffi.load('shell32.dll');

      const WIN_RECT = koffi.struct('WIN_RECT', {
        left: 'int32',
        top: 'int32',
        right: 'int32',
        bottom: 'int32',
      });
      const APPBARDATA = koffi.struct('APPBARDATA', {
        cbSize: 'uint32',
        hWnd: 'uintptr_t',
        uCallbackMessage: 'uint32',
        uEdge: 'uint32',
        rc: WIN_RECT,
        lParam: 'intptr_t',
      });
      const appBarDataSize = koffi.sizeof(APPBARDATA);
      void WIN_RECT;
      void APPBARDATA;

      const EnumWindowsProc = koffi.proto(
        'int __stdcall EnumWindowsProc(uintptr_t hwnd, intptr_t lParam)'
      );
      const PROCESS_MEMORY_COUNTERS = koffi.struct('PROCESS_MEMORY_COUNTERS', {
        cb: 'uint32',
        PageFaultCount: 'uint32',
        PeakWorkingSetSize: 'uintptr_t',
        WorkingSetSize: 'uintptr_t',
        QuotaPeakPagedPoolUsage: 'uintptr_t',
        QuotaPagedPoolUsage: 'uintptr_t',
        QuotaPeakNonPagedPoolUsage: 'uintptr_t',
        QuotaNonPagedPoolUsage: 'uintptr_t',
        PagefileUsage: 'uintptr_t',
        PeakPagefileUsage: 'uintptr_t',
      });
      const pmcStructSize = koffi.sizeof(PROCESS_MEMORY_COUNTERS);
      const ICONINFO = koffi.struct('ICONINFO', {
        fIcon: 'int',
        xHotspot: 'uint32',
        yHotspot: 'uint32',
        hbmMask: 'uintptr_t',
        hbmColor: 'uintptr_t',
      });
      const BITMAP = koffi.struct('BITMAP', {
        bmType: 'int32',
        bmWidth: 'int32',
        bmHeight: 'int32',
        bmWidthBytes: 'int32',
        bmPlanes: 'uint16',
        bmBitsPixel: 'uint16',
        bmBits: 'uintptr_t',
      });
      const BITMAPINFOHEADER = koffi.struct('BITMAPINFOHEADER', {
        biSize: 'uint32',
        biWidth: 'int32',
        biHeight: 'int32',
        biPlanes: 'uint16',
        biBitCount: 'uint16',
        biCompression: 'uint32',
        biSizeImage: 'uint32',
        biXPelsPerMeter: 'int32',
        biYPelsPerMeter: 'int32',
        biClrUsed: 'uint32',
        biClrImportant: 'uint32',
      });
      const bitmapStructSize = koffi.sizeof(BITMAP);
      void ICONINFO;
      void BITMAPINFOHEADER;
      const SystemPowerStatus = koffi.struct('SYSTEM_POWER_STATUS', {
        ACLineStatus: 'uint8',
        BatteryFlag: 'uint8',
        BatteryLifePercent: 'uint8',
        SystemStatusFlag: 'uint8',
        BatteryLifeTime: 'uint32',
        BatteryFullLifeTime: 'uint32',
      });
      const AccentPolicy = koffi.struct('ACCENT_POLICY', {
        AccentState: 'int',
        AccentFlags: 'int',
        GradientColor: 'uint32',
        AnimationId: 'int',
      });
      const WindowCompositionAttribData = koffi.struct('WINDOWCOMPOSITIONATTRIBDATA', {
        Attrib: 'int',
        pvData: 'ACCENT_POLICY*',
        cbData: 'uintptr_t',
      });

      let SetWindowCompositionAttribute: ((hwnd: bigint, data: unknown) => number) | null = null;
      try {
        SetWindowCompositionAttribute = user32.func(
          'int __stdcall SetWindowCompositionAttribute(uintptr_t hwnd, WINDOWCOMPOSITIONATTRIBDATA *data)'
        );
      } catch {
        SetWindowCompositionAttribute = null;
      }

      void SystemPowerStatus;
      void AccentPolicy;
      void WindowCompositionAttribData;

      this.bindings = {
        koffi,
        EnumWindowsProc,
        EnumWindows: user32.func('int __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)'),
        IsWindowVisible: user32.func('int __stdcall IsWindowVisible(uintptr_t hwnd)'),
        IsIconic: user32.func('int __stdcall IsIconic(uintptr_t hwnd)'),
        GetWindowLongW: user32.func('int32 __stdcall GetWindowLongW(uintptr_t hwnd, int nIndex)'),
        GetWindow: user32.func('uintptr_t __stdcall GetWindow(uintptr_t hwnd, uint32 uCmd)'),
        GetWindowTextLengthW: user32.func('int __stdcall GetWindowTextLengthW(uintptr_t hwnd)'),
        GetWindowTextW: user32.func(
          'int __stdcall GetWindowTextW(uintptr_t hwnd, _Out_ uint16 *buf, int maxCount)'
        ),
        GetClassNameW: user32.func(
          'int __stdcall GetClassNameW(uintptr_t hwnd, _Out_ uint16 *buf, int maxCount)'
        ),
        GetWindowRect: user32.func('int __stdcall GetWindowRect(uintptr_t hwnd, _Out_ int32 *rect)'),
        GetWindowThreadProcessId: user32.func(
          'uint32 __stdcall GetWindowThreadProcessId(uintptr_t hwnd, _Out_ uint32 *pid)'
        ),
        GetForegroundWindow: user32.func('uintptr_t __stdcall GetForegroundWindow()'),
        SetForegroundWindow: user32.func('int __stdcall SetForegroundWindow(uintptr_t hwnd)'),
        BringWindowToTop: user32.func('int __stdcall BringWindowToTop(uintptr_t hwnd)'),
        ShowWindow: user32.func('int __stdcall ShowWindow(uintptr_t hwnd, int nCmdShow)'),
        PostMessageW: user32.func(
          'int __stdcall PostMessageW(uintptr_t hwnd, uint32 msg, uintptr_t wParam, intptr_t lParam)'
        ),
        FindWindowW: user32.func('uintptr_t __stdcall FindWindowW(str16 cls, str16 title)'),
        SetWindowPos: user32.func(
          'int __stdcall SetWindowPos(uintptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32 flags)'
        ),
        SystemParametersInfoWGetStr: user32.func(
          'int __stdcall SystemParametersInfoW(uint32 action, uint32 uiParam, _Out_ uint16 *pvParam, uint32 fWinIni)'
        ),
        LockWorkStation: user32.func('int __stdcall LockWorkStation()'),
        keybd_event: user32.func(
          'void __stdcall keybd_event(uint8 bVk, uint8 bScan, uint32 dwFlags, uintptr_t dwExtraInfo)'
        ),
        SetWindowCompositionAttribute,
        DwmGetWindowAttribute: dwmapi.func(
          'int32 __stdcall DwmGetWindowAttribute(uintptr_t hwnd, uint32 attr, _Out_ uint32 *val, uint32 size)'
        ),
        DwmSetWindowAttribute: dwmapi.func(
          'int32 __stdcall DwmSetWindowAttribute(uintptr_t hwnd, uint32 attr, uint32 *val, uint32 size)'
        ),
        OpenProcess: kernel32.func(
          'uintptr_t __stdcall OpenProcess(uint32 access, int inherit, uint32 pid)'
        ),
        QueryFullProcessImageNameW: kernel32.func(
          'int __stdcall QueryFullProcessImageNameW(uintptr_t hProcess, uint32 flags, _Out_ uint16 *buf, _Inout_ uint32 *size)'
        ),
        CloseHandle: kernel32.func('int __stdcall CloseHandle(uintptr_t handle)'),
        GetSystemPowerStatus: kernel32.func(
          'int __stdcall GetSystemPowerStatus(_Out_ SYSTEM_POWER_STATUS *status)'
        ),
        SendMessageTimeoutW: user32.func(
          'intptr_t __stdcall SendMessageTimeoutW(uintptr_t hwnd, uint32 msg, uintptr_t wParam, intptr_t lParam, uint32 flags, uint32 timeout, _Out_ uintptr_t *res)'
        ),
        GetClassLongPtrW: user32.func(
          'uintptr_t __stdcall GetClassLongPtrW(uintptr_t hwnd, int nIndex)'
        ),
        PrivateExtractIconsW: user32.func(
          'uint32 __stdcall PrivateExtractIconsW(str16 szFileName, int nIconIndex, int cxIcon, int cyIcon, _Out_ uintptr_t *phicon, _Out_ uint32 *piconid, uint32 nIcons, uint32 flags)'
        ),
        GetIconInfo: user32.func('int __stdcall GetIconInfo(uintptr_t hicon, _Out_ ICONINFO *ii)'),
        DestroyIcon: user32.func('int __stdcall DestroyIcon(uintptr_t hicon)'),
        GetDC: user32.func('uintptr_t __stdcall GetDC(uintptr_t hwnd)'),
        ReleaseDC: user32.func('int __stdcall ReleaseDC(uintptr_t hwnd, uintptr_t hdc)'),
        GetObjectW: gdi32.func(
          'int __stdcall GetObjectW(uintptr_t h, int c, _Out_ BITMAP *bm)'
        ),
        GetDIBits: gdi32.func(
          'int __stdcall GetDIBits(uintptr_t hdc, uintptr_t hbm, uint32 start, uint32 lines, _Out_ uint8 *bits, _Inout_ BITMAPINFOHEADER *bi, uint32 usage)'
        ),
        DeleteObject: gdi32.func('int __stdcall DeleteObject(uintptr_t h)'),
        SetWindowDisplayAffinity: user32.func(
          'int __stdcall SetWindowDisplayAffinity(uintptr_t hwnd, uint32 dwAffinity)'
        ),
        CreateCompatibleDC: gdi32.func('uintptr_t __stdcall CreateCompatibleDC(uintptr_t hdc)'),
        CreateCompatibleBitmap: gdi32.func(
          'uintptr_t __stdcall CreateCompatibleBitmap(uintptr_t hdc, int cx, int cy)'
        ),
        SelectObject: gdi32.func('uintptr_t __stdcall SelectObject(uintptr_t hdc, uintptr_t h)'),
        SetStretchBltMode: gdi32.func('int __stdcall SetStretchBltMode(uintptr_t hdc, int mode)'),
        SetBrushOrgEx: gdi32.func(
          'int __stdcall SetBrushOrgEx(uintptr_t hdc, int x, int y, uintptr_t lppt)'
        ),
        StretchBlt: gdi32.func(
          'int __stdcall StretchBlt(uintptr_t hdcDest, int xDest, int yDest, int wDest, int hDest, uintptr_t hdcSrc, int xSrc, int ySrc, int wSrc, int hSrc, uint32 rop)'
        ),
        DeleteDC: gdi32.func('int __stdcall DeleteDC(uintptr_t hdc)'),
        TerminateProcess: kernel32.func(
          'int __stdcall TerminateProcess(uintptr_t hProcess, uint32 uExitCode)'
        ),
        GetProcessMemoryInfo: psapi.func(
          'int __stdcall GetProcessMemoryInfo(uintptr_t hProcess, _Out_ PROCESS_MEMORY_COUNTERS *pmc, uint32 cb)'
        ),
        SHAppBarMessage: shell32.func(
          'uintptr_t __stdcall SHAppBarMessage(uint32 dwMessage, _Inout_ APPBARDATA *pData)'
        ),
        SHQueryUserNotificationState: (() => {
          try {
            return shell32.func(
              'int32 __stdcall SHQueryUserNotificationState(_Out_ uint32 *pquns)'
            );
          } catch {
            return null;
          }
        })(),
        bitmapStructSize,
        pmcStructSize,
        appBarDataSize,
      };
    } catch (err) {
      console.error('[Win32Bridge] Failed to initialize koffi bindings:', err);
      this.bindings = null;
    }
  }

  isAvailable(): boolean {
    return this.bindings !== null;
  }

  private readUtf16(arr: Uint16Array, len: number): string {
    if (len <= 0) return '';
    return Buffer.from(arr.buffer, arr.byteOffset, len * 2).toString('utf16le');
  }

  private readUtf16Z(arr: Uint16Array): string {
    let end = 0;
    while (end < arr.length && arr[end] !== 0) end++;
    return this.readUtf16(arr, end);
  }

  private getWindowTitle(hwnd: bigint): string {
    const b = this.bindings;
    if (!b) return '';
    const len = b.GetWindowTextLengthW(hwnd);
    if (len <= 0) return '';
    const cap = Math.min(len + 1, 512);
    const buf = new Uint16Array(cap);
    const written = b.GetWindowTextW(hwnd, buf, cap);
    return this.readUtf16(buf, written).trim();
  }

  private getClassName(hwnd: bigint): string {
    const b = this.bindings;
    if (!b) return '';
    const buf = new Uint16Array(128);
    const written = b.GetClassNameW(hwnd, buf, 128);
    return this.readUtf16(buf, written);
  }

  private getProcessPath(pid: number): string {
    const b = this.bindings;
    if (!b || !pid) return '';
    const handle = b.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
    if (!handle || handle === 0n) return '';
    try {
      const buf = new Uint16Array(1024);
      const size = new Uint32Array([1024]);
      const ok = b.QueryFullProcessImageNameW(handle, 0, buf, size);
      if (!ok || size[0] <= 0) return '';
      return this.readUtf16(buf, size[0]);
    } finally {
      b.CloseHandle(handle);
    }
  }

  private isWindowCloaked(hwnd: bigint): boolean {
    const b = this.bindings;
    if (!b) return false;
    const out = new Uint32Array(1);
    const hr = b.DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out, 4);
    return hr === 0 && out[0] !== 0;
  }

  // Strictly READ-ONLY: retrieves user's current Windows desktop wallpaper file path
  getCurrentWallpaperPath(): string | null {
    const b = this.bindings;
    if (!b) return null;
    try {
      const buf = new Uint16Array(520);
      const ok = b.SystemParametersInfoWGetStr(SPI_GETDESKWALLPAPER, 520, buf, 0);
      if (!ok) return null;
      const wpPath = this.readUtf16Z(buf).trim();
      return wpPath || null;
    } catch {
      return null;
    }
  }

  // Excludes an AuraDesk overlay window from Windows screen capture so BitBlt sees straight through it
  setWindowExcludeFromCapture(nativeHandleBuffer: Buffer, exclude: boolean): boolean {
    const b = this.bindings;
    if (!b || nativeHandleBuffer.length < 4) return false;
    try {
      const hwnd = bufferToHwnd(nativeHandleBuffer);
      return b.SetWindowDisplayAffinity(hwnd, exclude ? WDA_EXCLUDEFROMCAPTURE : WDA_NONE) !== 0;
    } catch {
      return false;
    }
  }

  // Reserves screen top work area via native Windows AppBar API so maximized windows never overlap TopBar
  setTopAppBar(
    nativeHandleBuffer: Buffer,
    physRect: { left: number; top: number; right: number; bottom: number }
  ): boolean {
    const b = this.bindings;
    if (!b || nativeHandleBuffer.length < 4) return false;
    try {
      const hwnd = bufferToHwnd(nativeHandleBuffer);
      if (hwnd === 0n) return false;

      if (this.topAppBarHwnd !== 0n && this.topAppBarHwnd !== hwnd) {
        this.removeTopAppBar();
      }

      if (this.topAppBarHwnd === 0n) {
        const regData = {
          cbSize: b.appBarDataSize,
          hWnd: hwnd,
          uCallbackMessage: WM_APP_APPBAR,
          uEdge: ABE_TOP,
          rc: { left: 0, top: 0, right: 0, bottom: 0 },
          lParam: 0n,
        };
        const created = b.SHAppBarMessage(ABM_NEW, regData);
        if (!created) return false;
        this.topAppBarHwnd = hwnd;
      }

      const barHeight = Math.max(1, Math.round(physRect.bottom - physRect.top));
      const posData = {
        cbSize: b.appBarDataSize,
        hWnd: hwnd,
        uCallbackMessage: WM_APP_APPBAR,
        uEdge: ABE_TOP,
        rc: {
          left: Math.round(physRect.left),
          top: Math.round(physRect.top),
          right: Math.round(physRect.right),
          bottom: Math.round(physRect.top) + barHeight,
        },
        lParam: 0n,
      };
      b.SHAppBarMessage(ABM_QUERYPOS, posData);
      posData.rc.bottom = posData.rc.top + barHeight;
      b.SHAppBarMessage(ABM_SETPOS, posData);
      return true;
    } catch {
      return false;
    }
  }

  removeTopAppBar(): void {
    const b = this.bindings;
    if (!b || this.topAppBarHwnd === 0n) return;
    try {
      const remData = {
        cbSize: b.appBarDataSize,
        hWnd: this.topAppBarHwnd,
        uCallbackMessage: 0,
        uEdge: 0,
        rc: { left: 0, top: 0, right: 0, bottom: 0 },
        lParam: 0n,
      };
      b.SHAppBarMessage(ABM_REMOVE, remData);
    } catch {
      // ignore
    } finally {
      this.topAppBarHwnd = 0n;
    }
  }

  // Places desktop-pinned widgets cleanly behind normal application windows without stealing focus
  sendWindowToBottom(nativeHandleBuffer: Buffer): boolean {
    const b = this.bindings;
    if (!b || nativeHandleBuffer.length < 4) return false;
    try {
      const hwnd = bufferToHwnd(nativeHandleBuffer);
      if (hwnd === 0n) return false;
      return (
        b.SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE) !==
        0
      );
    } catch {
      return false;
    }
  }

  // Fast (~2.5-3.5ms) GDI StretchBlt region capture into RGBA buffer for WebGL2 Liquid Glass (per-slot persistent GDI buffers)
  captureScreenRegionRgba(
    srcX: number,
    srcY: number,
    srcW: number,
    srcH: number,
    dstW: number,
    dstH: number,
    slotKey = 'dock'
  ): { rgba: Uint8Array; fingerprint: number } | null {
    const b = this.bindings;
    if (!b || srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) return null;
    const screenDC = b.GetDC(0n);
    if (!screenDC || screenDC === 0n) return null;

    try {
      let slot = this.captureSlots.get(slotKey);
      if (!slot || slot.w !== dstW || slot.h !== dstH) {
        if (slot) this.disposeCaptureSlot(slot);
        const memDC = b.CreateCompatibleDC(screenDC);
        if (!memDC || memDC === 0n) return null;
        const hbm = b.CreateCompatibleBitmap(screenDC, dstW, dstH);
        if (!hbm || hbm === 0n) {
          b.DeleteDC(memDC);
          return null;
        }
        const oldObj = b.SelectObject(memDC, hbm);
        b.SetStretchBltMode(memDC, HALFTONE);
        b.SetBrushOrgEx(memDC, 0, 0, 0n);
        slot = {
          memDC,
          hbm,
          oldObj,
          w: dstW,
          h: dstH,
          buf: Buffer.alloc(dstW * dstH * 4),
        };
        this.captureSlots.set(slotKey, slot);
      }

      const ok = b.StretchBlt(
        slot.memDC,
        0,
        0,
        dstW,
        dstH,
        screenDC,
        Math.round(srcX),
        Math.round(srcY),
        Math.round(srcW),
        Math.round(srcH),
        SRCCOPY
      );
      if (!ok) return null;

      const bi = {
        biSize: 40,
        biWidth: dstW,
        biHeight: -dstH, // top-down
        biPlanes: 1,
        biBitCount: 32,
        biCompression: 0,
        biSizeImage: 0,
        biXPelsPerMeter: 0,
        biYPelsPerMeter: 0,
        biClrUsed: 0,
        biClrImportant: 0,
      };

      const lines = b.GetDIBits(slot.memDC, slot.hbm, 0, dstH, slot.buf, bi, 0);
      if (!lines) return null;

      // Convert BGRA -> RGBA in a fresh Uint8Array for WebGL texImage2D + change fingerprint
      const len = dstW * dstH * 4;
      const rgba = new Uint8Array(len);
      const src = slot.buf;
      let fp = 2166136261 >>> 0;

      for (let i = 0; i < len; i += 4) {
        const bl = src[i];
        const gr = src[i + 1];
        const rd = src[i + 2];
        rgba[i] = rd;
        rgba[i + 1] = gr;
        rgba[i + 2] = bl;
        rgba[i + 3] = 255;

        if ((i & 31) === 0) {
          fp = Math.imul(fp ^ ((rd >> 3) | ((gr >> 3) << 5) | ((bl >> 3) << 10)), 16777619) >>> 0;
        }
      }

      return { rgba, fingerprint: fp };
    } catch {
      return null;
    } finally {
      b.ReleaseDC(0n, screenDC);
    }
  }

  private disposeCaptureSlot(slot: CaptureSlot): void {
    const b = this.bindings;
    if (!b) return;
    try {
      if (slot.memDC !== 0n) {
        if (slot.oldObj !== 0n) b.SelectObject(slot.memDC, slot.oldObj);
        if (slot.hbm !== 0n) b.DeleteObject(slot.hbm);
        b.DeleteDC(slot.memDC);
      }
    } catch {
      // ignore
    }
  }

  disposeCaptureResources(): void {
    for (const slot of this.captureSlots.values()) {
      this.disposeCaptureSlot(slot);
    }
    this.captureSlots.clear();
  }

  // Real-time Windows 10/11 DWM Acrylic blur behind transparent overlay windows
  setWindowAcrylic(
    nativeHandleBuffer: Buffer,
    enabled: boolean,
    theme: ThemeMode,
    rounded = true
  ): boolean {
    const b = this.bindings;
    if (!b || !b.SetWindowCompositionAttribute || nativeHandleBuffer.length < 4) return false;
    try {
      const hwnd = bufferToHwnd(nativeHandleBuffer);
      // Tint color in AABBGGRR format (very subtle light-glass or dark-glass tint)
      const tint =
        theme === 'light'
          ? 0x22ffffff // subtle airy luminous white acrylic
          : 0x381e1a18; // subtle obsidian acrylic

      const policy = {
        AccentState: enabled ? ACCENT_ENABLE_ACRYLICBLURBEHIND : ACCENT_DISABLED,
        AccentFlags: enabled ? 2 : 0,
        GradientColor: enabled ? tint : 0,
        AnimationId: 0,
      };
      const data = {
        Attrib: WCA_ACCENT_POLICY,
        pvData: policy,
        cbData: 16,
      };
      const ok = b.SetWindowCompositionAttribute(hwnd, data) !== 0;
      if (rounded) {
        const pref = new Uint32Array([DWMWCP_ROUND]);
        b.DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, pref, 4);
      }
      return ok;
    } catch {
      return false;
    }
  }

  listRunningWindows(): RunningWindowInfo[] {
    const b = this.bindings;
    if (!b) return [];

    const ownPid = process.pid;
    const fgHwnd = BigInt(b.GetForegroundWindow() || 0);
    const results: RunningWindowInfo[] = [];

    const cb = b.koffi.register((rawHwnd: bigint | number) => {
      try {
        const hwnd = BigInt(rawHwnd);
        if (hwnd === 0n) return 1;
        if (!b.IsWindowVisible(hwnd)) return 1;

        const style = b.GetWindowLongW(hwnd, GWL_STYLE);
        if ((style & WS_DISABLED) !== 0) return 1;

        const exStyle = b.GetWindowLongW(hwnd, GWL_EXSTYLE);
        if ((exStyle & WS_EX_TOOLWINDOW) !== 0) return 1;

        const owner = BigInt(b.GetWindow(hwnd, GW_OWNER) || 0);
        if (owner !== 0n && (exStyle & WS_EX_APPWINDOW) === 0) return 1;

        const title = this.getWindowTitle(hwnd);
        if (!title) return 1;

        const className = this.getClassName(hwnd);
        if (IGNORED_CLASSES.has(className)) return 1;
        if (this.isWindowCloaked(hwnd)) return 1;

        const pidArr = new Uint32Array(1);
        b.GetWindowThreadProcessId(hwnd, pidArr);
        const pid = pidArr[0];
        if (!pid || pid === ownPid) return 1;

        const exePath = this.getProcessPath(pid);
        if (!exePath) return 1;

        const exeBase = path.basename(exePath).toLowerCase();
        if (IGNORED_EXE_BASENAMES.has(exeBase)) return 1;
        if (
          exeBase === 'explorer.exe' &&
          className !== 'CabinetWClass' &&
          className !== 'ExploreWClass'
        ) {
          return 1;
        }

        results.push({
          hwnd: hwnd.toString(),
          pid,
          title,
          appName: friendlyAppName(exePath, title),
          exePath,
          isMinimized: b.IsIconic(hwnd) !== 0,
          isForeground: hwnd === fgHwnd,
        });
      } catch {
        // skip
      }
      return 1;
    }, b.koffi.pointer(b.EnumWindowsProc as never));

    try {
      b.EnumWindows(cb, 0);
    } finally {
      b.koffi.unregister(cb);
    }

    return results;
  }

  getForegroundInfo(): ForegroundInfo {
    const b = this.bindings;
    if (!b) {
      return { hwnd: null, appName: '桌面', windowTitle: '', exePath: '' };
    }
    const hwnd = BigInt(b.GetForegroundWindow() || 0);
    if (hwnd === 0n) {
      return { hwnd: null, appName: '桌面', windowTitle: '', exePath: '' };
    }

    const className = this.getClassName(hwnd);
    if (className === 'Progman' || className === 'WorkerW') {
      return { hwnd: null, appName: '桌面', windowTitle: '', exePath: '' };
    }

    const pidArr = new Uint32Array(1);
    b.GetWindowThreadProcessId(hwnd, pidArr);
    const pid = pidArr[0];
    if (!pid || pid === process.pid) {
      return { hwnd: null, appName: 'AuraDesk', windowTitle: '', exePath: '' };
    }

    const exePath = this.getProcessPath(pid);
    const title = this.getWindowTitle(hwnd);
    if (!exePath) {
      return { hwnd: hwnd.toString(), appName: title || '桌面', windowTitle: title, exePath: '' };
    }
    return {
      hwnd: hwnd.toString(),
      appName: friendlyAppName(exePath, title),
      windowTitle: title,
      exePath,
    };
  }

  // Detects true exclusive D3D fullscreen, native fullscreen, AND borderless popup games shifted by TopBar AppBar (uses physical monitor pixels!)
  detectForegroundFullscreen(monitorPhysBounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): FullscreenDetection {
    const b = this.bindings;
    if (!b) return { fullscreen: false, hwnd: null, shiftedBorderless: false };
    try {
      const hwnd = BigInt(b.GetForegroundWindow() || 0);
      if (hwnd === 0n) return { fullscreen: false, hwnd: null, shiftedBorderless: false };

      const className = this.getClassName(hwnd);
      if (IGNORED_CLASSES.has(className)) {
        return { fullscreen: false, hwnd: null, shiftedBorderless: false };
      }

      const pidArr = new Uint32Array(1);
      b.GetWindowThreadProcessId(hwnd, pidArr);
      if (!pidArr[0] || pidArr[0] === process.pid) {
        return { fullscreen: false, hwnd: null, shiftedBorderless: false };
      }

      // 1. Official Windows Shell check for exclusive Direct3D / Vulkan / OpenGL fullscreen games
      if (b.SHQueryUserNotificationState) {
        const stateOut = new Uint32Array(1);
        if (b.SHQueryUserNotificationState(stateOut) === 0 && stateOut[0] === QUNS_RUNNING_D3D_FULL_SCREEN) {
          return { fullscreen: true, hwnd: hwnd.toString(), shiftedBorderless: false };
        }
      }

      // 2. Physical monitor rect comparison (GetWindowRect always returns physical screen pixels)
      const rect = new Int32Array(4); // left, top, right, bottom
      if (!b.GetWindowRect(hwnd, rect)) {
        return { fullscreen: false, hwnd: null, shiftedBorderless: false };
      }
      const w = rect[2] - rect[0];
      const h = rect[3] - rect[1];
      const monRight = monitorPhysBounds.x + monitorPhysBounds.width;
      const monBottom = monitorPhysBounds.y + monitorPhysBounds.height;

      const coversFullScreen =
        rect[0] <= monitorPhysBounds.x + 2 &&
        rect[1] <= monitorPhysBounds.y + 2 &&
        w >= monitorPhysBounds.width - 4 &&
        h >= monitorPhysBounds.height - 4;
      if (coversFullScreen) {
        return { fullscreen: true, hwnd: hwnd.toString(), shiftedBorderless: false };
      }

      // 3. Borderless popup game window (no WS_CAPTION / WS_THICKFRAME) shifted down by our TopBar AppBar
      const style = b.GetWindowLongW(hwnd, GWL_STYLE);
      const isBorderlessPopup =
        (style & WS_CAPTION) !== WS_CAPTION && (style & WS_THICKFRAME) === 0;
      const spansFullWidth =
        rect[0] <= monitorPhysBounds.x + 2 && rect[2] >= monRight - 2 && w >= monitorPhysBounds.width - 4;
      const shiftedFromTop =
        rect[1] > monitorPhysBounds.y + 2 &&
        rect[1] <= monitorPhysBounds.y + 72 &&
        (rect[3] >= monBottom - 4 || h >= monitorPhysBounds.height - 72);

      if (isBorderlessPopup && spansFullWidth && shiftedFromTop) {
        return { fullscreen: true, hwnd: hwnd.toString(), shiftedBorderless: true };
      }

      return { fullscreen: false, hwnd: null, shiftedBorderless: false };
    } catch {
      return { fullscreen: false, hwnd: null, shiftedBorderless: false };
    }
  }

  isForegroundFullscreen(monitorPhysBounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }): boolean {
    return this.detectForegroundFullscreen(monitorPhysBounds).fullscreen;
  }

  // Re-aligns a borderless fullscreen game back to exact physical (x, y, width, height) after releasing TopBar AppBar
  realignBorderlessWindow(
    hwndStr: string,
    monPhys: { x: number; y: number; width: number; height: number }
  ): boolean {
    const b = this.bindings;
    if (!b) return false;
    try {
      const hwnd = BigInt(hwndStr);
      if (hwnd === 0n) return false;
      return (
        b.SetWindowPos(
          hwnd,
          0n,
          Math.round(monPhys.x),
          Math.round(monPhys.y),
          Math.round(monPhys.width),
          Math.round(monPhys.height),
          SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED
        ) !== 0
      );
    } catch {
      return false;
    }
  }

  focusWindow(hwndStr: string): boolean {
    const b = this.bindings;
    if (!b) return false;
    try {
      const hwnd = BigInt(hwndStr);
      if (hwnd === 0n) return false;
      if (b.IsIconic(hwnd) !== 0) {
        b.ShowWindow(hwnd, SW_RESTORE);
      } else {
        b.ShowWindow(hwnd, SW_SHOW);
      }
      b.keybd_event(VK_MENU, 0, 0, 0n);
      b.keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0n);
      b.BringWindowToTop(hwnd);
      return b.SetForegroundWindow(hwnd) !== 0;
    } catch {
      return false;
    }
  }

  minimizeWindow(hwndStr: string): boolean {
    const b = this.bindings;
    if (!b) return false;
    try {
      const hwnd = BigInt(hwndStr);
      if (hwnd === 0n) return false;
      return b.ShowWindow(hwnd, SW_MINIMIZE) !== 0;
    } catch {
      return false;
    }
  }

  closeWindow(hwndStr: string): boolean {
    const b = this.bindings;
    if (!b) return false;
    try {
      const hwnd = BigInt(hwndStr);
      if (hwnd === 0n) return false;
      return b.PostMessageW(hwnd, WM_CLOSE, 0n, 0n) !== 0;
    } catch {
      return false;
    }
  }

  snapWindow(
    hwndStr: string,
    mode: WindowSnapMode,
    workArea: { x: number; y: number; width: number; height: number }
  ): boolean {
    const b = this.bindings;
    if (!b) return false;
    try {
      const hwnd = BigInt(hwndStr);
      if (hwnd === 0n) return false;
      if (mode === 'minimize') return b.ShowWindow(hwnd, SW_MINIMIZE) !== 0;
      if (mode === 'maximize') return b.ShowWindow(hwnd, SW_MAXIMIZE) !== 0;

      b.ShowWindow(hwnd, SW_RESTORE);
      const halfW = Math.floor(workArea.width / 2);
      if (mode === 'left') {
        return (
          b.SetWindowPos(
            hwnd,
            0n,
            workArea.x,
            workArea.y,
            halfW,
            workArea.height,
            SWP_NOZORDER | SWP_NOACTIVATE
          ) !== 0
        );
      }
      if (mode === 'right') {
        return (
          b.SetWindowPos(
            hwnd,
            0n,
            workArea.x + halfW,
            workArea.y,
            workArea.width - halfW,
            workArea.height,
            SWP_NOZORDER | SWP_NOACTIVATE
          ) !== 0
        );
      }
      // center (76% x 80% of workArea)
      const cw = Math.round(workArea.width * 0.76);
      const ch = Math.round(workArea.height * 0.8);
      const cx = Math.round(workArea.x + (workArea.width - cw) / 2);
      const cy = Math.round(workArea.y + (workArea.height - ch) / 2);
      return b.SetWindowPos(hwnd, 0n, cx, cy, cw, ch, SWP_NOZORDER | SWP_NOACTIVATE) !== 0;
    } catch {
      return false;
    }
  }

  toggleShowDesktop(): void {
    const b = this.bindings;
    if (!b) return;
    b.keybd_event(VK_LWIN, 0, 0, 0n);
    b.keybd_event(VK_D, 0, 0, 0n);
    b.keybd_event(VK_D, 0, KEYEVENTF_KEYUP, 0n);
    b.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0n);
  }

  toggleStartMenu(): void {
    const b = this.bindings;
    if (!b) return;
    // Simulates pressing and releasing the Left Win key to open/close Windows Start Menu
    b.keybd_event(VK_LWIN, 0, 0, 0n);
    b.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0n);
  }

  toggleSystemSearch(): void {
    const b = this.bindings;
    if (!b) return;
    // Simulates Win + S to invoke Windows native system search
    b.keybd_event(VK_LWIN, 0, 0, 0n);
    b.keybd_event(VK_S, 0, 0, 0n);
    b.keybd_event(VK_S, 0, KEYEVENTF_KEYUP, 0n);
    b.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0n);
  }

  openWindowsQuickSettings(): void {
    const b = this.bindings;
    if (!b) return;
    // Simulates Win + A to open Windows 11 native Quick Settings panel
    b.keybd_event(VK_LWIN, 0, 0, 0n);
    b.keybd_event(VK_A, 0, 0, 0n);
    b.keybd_event(VK_A, 0, KEYEVENTF_KEYUP, 0n);
    b.keybd_event(VK_LWIN, 0, KEYEVENTF_KEYUP, 0n);
  }

  private hiconToBgraBitmap(
    hicon: bigint
  ): { bgra: Buffer; width: number; height: number } | null {
    const b = this.bindings;
    if (!b || !hicon || hicon === 0n) return null;

    const ii: Record<string, number | bigint> = {};
    if (!b.GetIconInfo(hicon, ii)) return null;

    const hbmColor = BigInt(ii.hbmColor || 0);
    const hbmMask = BigInt(ii.hbmMask || 0);

    try {
      if (hbmColor === 0n) return null;
      const bm: Record<string, number | bigint> = {};
      if (!b.GetObjectW(hbmColor, b.bitmapStructSize, bm)) return null;

      const width = Number(bm.bmWidth || 0);
      const height = Number(bm.bmHeight || 0);
      if (width <= 0 || height <= 0 || width > 512 || height > 512) return null;

      const bgra = Buffer.alloc(width * height * 4);
      const bi = {
        biSize: 40,
        biWidth: width,
        biHeight: -height,
        biPlanes: 1,
        biBitCount: 32,
        biCompression: 0,
        biSizeImage: 0,
        biXPelsPerMeter: 0,
        biYPelsPerMeter: 0,
        biClrUsed: 0,
        biClrImportant: 0,
      };

      const hdc = b.GetDC(0n);
      try {
        const lines = b.GetDIBits(hdc, hbmColor, 0, height, bgra, bi, 0);
        if (!lines) return null;

        let hasAlpha = false;
        for (let i = 3; i < bgra.length; i += 4) {
          if (bgra[i] !== 0) {
            hasAlpha = true;
            break;
          }
        }

        // Legacy 24-bit icons have all-zero alpha bytes; reconstruct alpha from AND mask
        if (!hasAlpha && hbmMask !== 0n) {
          const maskBuf = Buffer.alloc(width * height * 4);
          const maskBi = { ...bi };
          const maskLines = b.GetDIBits(hdc, hbmMask, 0, height, maskBuf, maskBi, 0);
          if (maskLines) {
            for (let i = 0; i < bgra.length; i += 4) {
              bgra[i + 3] = maskBuf[i] === 0 ? 255 : 0;
            }
          }
        }
      } finally {
        if (hdc && hdc !== 0n) b.ReleaseDC(0n, hdc);
      }

      let hasVisible = false;
      for (let i = 3; i < bgra.length; i += 4) {
        if (bgra[i] > 16) {
          hasVisible = true;
          break;
        }
      }
      if (!hasVisible) return null;

      return { bgra, width, height };
    } catch {
      return null;
    } finally {
      if (hbmColor !== 0n) b.DeleteObject(hbmColor);
      if (hbmMask !== 0n) b.DeleteObject(hbmMask);
    }
  }

  extractHighResIconBitmap(
    filePath: string,
    size = 128,
    iconIndex = 0
  ): { bgra: Buffer; width: number; height: number } | null {
    const b = this.bindings;
    if (!b || !filePath) return null;
    try {
      const hiconOut: bigint[] = [0n];
      const iconIdOut: number[] = [0];
      const count = b.PrivateExtractIconsW(
        filePath,
        iconIndex,
        size,
        size,
        hiconOut,
        iconIdOut,
        1,
        0
      );
      if (!count || !hiconOut[0] || hiconOut[0] === 0n) return null;
      const hicon = BigInt(hiconOut[0]);
      try {
        return this.hiconToBgraBitmap(hicon);
      } finally {
        b.DestroyIcon(hicon);
      }
    } catch {
      return null;
    }
  }

  extractWindowIconBitmap(
    hwndStr: string
  ): { bgra: Buffer; width: number; height: number } | null {
    const b = this.bindings;
    if (!b || !hwndStr) return null;
    try {
      const hwnd = BigInt(hwndStr);
      if (hwnd === 0n) return null;

      const tryMsg = (iconKind: bigint): bigint => {
        const resOut: bigint[] = [0n];
        const ok = b.SendMessageTimeoutW(hwnd, WM_GETICON, iconKind, 0n, SMTO_ABORTIFHUNG, 120, resOut);
        return ok && resOut[0] ? BigInt(resOut[0]) : 0n;
      };

      const candidates: bigint[] = [
        tryMsg(ICON_BIG),
        BigInt(b.GetClassLongPtrW(hwnd, GCLP_HICON) || 0),
        tryMsg(ICON_SMALL2),
      ];

      for (const hicon of candidates) {
        if (hicon !== 0n) {
          // Borrowed window HICON: never DestroyIcon
          const bmp = this.hiconToBgraBitmap(hicon);
          if (bmp) return bmp;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  listBackgroundProcesses(): RawBackgroundProcess[] {
    const b = this.bindings;
    if (!b) return [];

    const ownPid = process.pid;
    const ownExeLower = process.execPath.toLowerCase();
    const windirLower = `${(process.env.WINDIR || 'C:\\Windows').toLowerCase()}\\`;

    interface Acc {
      exePath: string;
      name: string;
      pids: Set<number>;
      memBytes: number;
      hasVisibleWindow: boolean;
      primaryHwnd: string | null;
      windowTitle: string;
      allHwnds: Set<string>;
    }

    const byExe = new Map<string, Acc>();
    const pidMemCounted = new Set<number>();

    const cb = b.koffi.register((rawHwnd: bigint | number) => {
      try {
        const hwnd = BigInt(rawHwnd);
        if (hwnd === 0n) return 1;

        const pidArr = new Uint32Array(1);
        b.GetWindowThreadProcessId(hwnd, pidArr);
        const pid = pidArr[0];
        if (!pid || pid === ownPid) return 1;

        const hp = b.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if (!hp || hp === 0n) return 1;

        let exePath = '';
        let memBytes = 0;
        try {
          const buf = new Uint16Array(1024);
          const sz = new Uint32Array([1024]);
          if (b.QueryFullProcessImageNameW(hp, 0, buf, sz) && sz[0] > 0) {
            exePath = this.readUtf16(buf, sz[0]);
          }
          if (exePath && !pidMemCounted.has(pid)) {
            const pmc: Record<string, number | bigint> = { cb: b.pmcStructSize };
            if (b.GetProcessMemoryInfo(hp, pmc, b.pmcStructSize)) {
              memBytes = Number(pmc.WorkingSetSize || 0);
            }
            pidMemCounted.add(pid);
          }
        } finally {
          b.CloseHandle(hp);
        }

        if (!exePath) return 1;
        const low = exePath.toLowerCase();
        if (
          low === ownExeLower ||
          low.startsWith(windirLower) ||
          low.includes('\\systemapps\\') ||
          low.includes('\\edgewebview\\') ||
          low.includes('\\windowsapps\\microsoft.') ||
          low.includes('\\windowsapps\\microsoftwindows.')
        ) {
          return 1;
        }

        const base = path.basename(low);
        if (IGNORED_EXE_BASENAMES.has(base) || BG_IGNORED_BASENAMES.has(base)) return 1;

        // Determine if this window is a real user-visible app window (vs hidden tray/message window)
        const isVis = b.IsWindowVisible(hwnd) !== 0;
        const style = isVis ? b.GetWindowLongW(hwnd, GWL_STYLE) : 0;
        const exStyle = isVis ? b.GetWindowLongW(hwnd, GWL_EXSTYLE) : 0;
        const owner = isVis ? BigInt(b.GetWindow(hwnd, GW_OWNER) || 0) : 0n;
        const title = isVis ? this.getWindowTitle(hwnd) : '';
        const className = isVis ? this.getClassName(hwnd) : '';
        const realVisible =
          isVis &&
          (style & WS_DISABLED) === 0 &&
          (exStyle & WS_EX_TOOLWINDOW) === 0 &&
          (owner === 0n || (exStyle & WS_EX_APPWINDOW) !== 0) &&
          Boolean(title) &&
          !IGNORED_CLASSES.has(className) &&
          !this.isWindowCloaked(hwnd);

        const existing = byExe.get(low);
        if (existing) {
          existing.pids.add(pid);
          existing.memBytes += memBytes;
          existing.allHwnds.add(hwnd.toString());
          if (realVisible) {
            existing.hasVisibleWindow = true;
            if (!existing.primaryHwnd) {
              existing.primaryHwnd = hwnd.toString();
              existing.windowTitle = title;
            }
          }
        } else {
          byExe.set(low, {
            exePath,
            name: friendlyAppName(exePath, title || undefined),
            pids: new Set([pid]),
            memBytes,
            hasVisibleWindow: realVisible,
            primaryHwnd: realVisible ? hwnd.toString() : null,
            windowTitle: realVisible ? title : '',
            allHwnds: new Set([hwnd.toString()]),
          });
        }
      } catch {
        // skip
      }
      return 1;
    }, b.koffi.pointer(b.EnumWindowsProc as never));

    try {
      b.EnumWindows(cb, 0);
    } finally {
      b.koffi.unregister(cb);
    }

    return [...byExe.values()]
      .map((item) => ({
        exePath: item.exePath,
        name: item.name,
        pids: [...item.pids],
        memoryMb: Math.max(1, Math.round(item.memBytes / (1024 * 1024))),
        hasVisibleWindow: item.hasVisibleWindow,
        primaryHwnd: item.primaryHwnd,
        windowTitle: item.windowTitle,
        allHwnds: [...item.allHwnds],
      }))
      .sort((a, b) => {
        if (a.hasVisibleWindow !== b.hasVisibleWindow) {
          return a.hasVisibleWindow ? 1 : -1;
        }
        return b.memoryMb - a.memoryMb;
      });
  }

  terminateProcessSafe(pid: number): boolean {
    const b = this.bindings;
    if (!b || !Number.isInteger(pid) || pid <= 4 || pid === process.pid) return false;
    const exePath = this.getProcessPath(pid);
    if (!exePath) return false;
    const low = exePath.toLowerCase();
    const windirLower = `${(process.env.WINDIR || 'C:\\Windows').toLowerCase()}\\`;
    if (
      low === process.execPath.toLowerCase() ||
      low.startsWith(windirLower) ||
      path.basename(low) === 'auradesk.exe'
    ) {
      return false;
    }
    const handle = b.OpenProcess(PROCESS_TERMINATE, 0, pid);
    if (!handle || handle === 0n) return false;
    try {
      return b.TerminateProcess(handle, 0) !== 0;
    } finally {
      b.CloseHandle(handle);
    }
  }

  sendMediaKey(action: MediaAction): void {
    const b = this.bindings;
    if (!b) return;
    const vk =
      action === 'prev'
        ? VK_MEDIA_PREV_TRACK
        : action === 'next'
          ? VK_MEDIA_NEXT_TRACK
          : VK_MEDIA_PLAY_PAUSE;
    b.keybd_event(vk, 0, 0, 0n);
    b.keybd_event(vk, 0, KEYEVENTF_KEYUP, 0n);
  }

  lockWorkStation(): void {
    this.bindings?.LockWorkStation();
  }

  setWindowsTaskbarVisible(visible: boolean): boolean {
    const b = this.bindings;
    if (!b) return false;
    try {
      const cmd = visible ? SW_SHOW : SW_HIDE;
      const primary = BigInt(b.FindWindowW('Shell_TrayWnd', null) || 0);
      if (primary !== 0n) {
        b.ShowWindow(primary, cmd);
      }
      const secondary = BigInt(b.FindWindowW('Shell_SecondaryTrayWnd', null) || 0);
      if (secondary !== 0n) {
        b.ShowWindow(secondary, cmd);
      }
      this.taskbarHiddenByUs = !visible;
      return true;
    } catch {
      return false;
    }
  }

  restoreTaskbarIfHidden(): void {
    if (this.taskbarHiddenByUs) {
      this.setWindowsTaskbarVisible(true);
    }
  }

  // Returns physical pixel bounds and visibility of the Windows primary taskbar (Shell_TrayWnd)
  getTaskbarPhysicalBounds(): {
    left: number;
    top: number;
    right: number;
    bottom: number;
    visible: boolean;
  } | null {
    const b = this.bindings;
    if (!b) return null;
    try {
      const tb = BigInt(b.FindWindowW('Shell_TrayWnd', null) || 0);
      if (tb === 0n) return null;
      const visible = b.IsWindowVisible(tb) !== 0;
      const rect = new Int32Array(4);
      if (!b.GetWindowRect(tb, rect)) return null;
      return {
        left: rect[0],
        top: rect[1],
        right: rect[2],
        bottom: rect[3],
        visible,
      };
    } catch {
      return null;
    }
  }

  getPowerStatus(): PowerStatus {
    const b = this.bindings;
    if (!b) return { batteryPercent: null, batteryCharging: false };
    try {
      const status = {
        ACLineStatus: 0,
        BatteryFlag: 0,
        BatteryLifePercent: 255,
        SystemStatusFlag: 0,
        BatteryLifeTime: 0,
        BatteryFullLifeTime: 0,
      };
      const ok = b.GetSystemPowerStatus(status);
      if (!ok || status.BatteryLifePercent === 255 || (status.BatteryFlag & 128) !== 0) {
        return { batteryPercent: null, batteryCharging: false };
      }
      return {
        batteryPercent: Math.min(100, Math.max(0, status.BatteryLifePercent)),
        batteryCharging: status.ACLineStatus === 1,
      };
    } catch {
      return { batteryPercent: null, batteryCharging: false };
    }
  }
}

export const win32 = new Win32Bridge();
