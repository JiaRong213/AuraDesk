import { app, shell } from 'electron';
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type {
  AudioEndpointDevice,
  AutoLaunchStatus,
  ControlHubState,
  DesktopDrawerItem,
  DesktopDrawerView,
  FolderStackItem,
  FolderStackView,
  NetworkStatus,
  VolumeStatus,
  WinQuickAction,
  WinSettingsPage,
} from '../shared/types';
import { getFileIconDataUrl } from './appsService';
import { win32 } from './win32';

// Persistent lightweight PowerShell CoreAudio + WMI Brightness COM helper
// Supports master output volume/mute, microphone volume/mute, active output/input device switching, and laptop brightness
const AUDIO_HELPER_SCRIPT = `
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)

$code = @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

[StructLayout(LayoutKind.Sequential)]
public struct PROPERTYKEY {
  public Guid fmtid;
  public uint pid;
}

[StructLayout(LayoutKind.Sequential)]
public struct PROPVARIANT {
  public ushort vt;
  public ushort r1;
  public ushort r2;
  public ushort r3;
  public IntPtr val;
  public IntPtr val2;
}

[Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPropertyStore {
  int GetCount(out uint cProps);
  int GetAt(uint iProp, out PROPERTYKEY pkey);
  int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
  int SetValue(ref PROPERTYKEY key, ref PROPVARIANT pv);
  int Commit();
}

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int RegisterControlChangeNotify(IntPtr pNotify);
  int UnregisterControlChangeNotify(IntPtr pNotify);
  int GetChannelCount(out int pnChannelCount);
  int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
  int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
  int GetMasterVolumeLevel(out float pfLevelDB);
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
  int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
  int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
  int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute(out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid id, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object interfacePointer);
  int OpenPropertyStore(int stgmAccess, out IPropertyStore properties);
  int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
  int GetState(out int state);
}

[Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection {
  int GetCount(out uint count);
  int Item(uint index, out IMMDevice device);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int EnumAudioEndpoints(int dataFlow, int stateMask, out IMMDeviceCollection devices);
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppDevice);
}

[Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IPolicyConfig {
  int GetMixFormat(string a, IntPtr b);
  int GetDeviceFormat(string a, int b, IntPtr c);
  int ResetDeviceFormat(string a);
  int SetDeviceFormat(string a, IntPtr b, IntPtr c);
  int GetProcessingPeriod(string a, int b, IntPtr c, IntPtr d);
  int SetProcessingPeriod(string a, IntPtr b);
  int GetShareMode(string a, IntPtr b);
  int SetShareMode(string a, IntPtr b);
  int GetPropertyValue(string a, IntPtr b, IntPtr c);
  int SetPropertyValue(string a, IntPtr b, IntPtr c);
  int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string wszDeviceId, int eRole);
  int SetEndpointVisibility(string a, int b);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}
[ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] class PolicyConfigClient {}

public static class AuraAudio {
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT pvar);

  private static string Esc(string s) {
    if (string.IsNullOrEmpty(s)) return "";
    var sb = new StringBuilder(s.Length + 8);
    foreach (char c in s) {
      if (c == '\\\\') sb.Append("\\\\\\\\");
      else if (c == '"') sb.Append("\\\\\\"");
      else if (c == '\\n') sb.Append("\\\\n");
      else if (c == '\\r') sb.Append("\\\\r");
      else if (c == '\\t') sb.Append("\\\\t");
      else if (c >= 32) sb.Append(c);
    }
    return sb.ToString();
  }

  private static IAudioEndpointVolume GetEndpointVol(int flow) {
    var en = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    IMMDevice dev;
    if (en.GetDefaultAudioEndpoint(flow, 1, out dev) != 0 || dev == null) return null;
    Guid iid = typeof(IAudioEndpointVolume).GUID;
    object obj;
    dev.Activate(ref iid, 23, IntPtr.Zero, out obj);
    return obj as IAudioEndpointVolume;
  }

  private static string GetFriendlyName(IMMDevice dev) {
    try {
      IPropertyStore store;
      dev.OpenPropertyStore(0, out store);
      var key = new PROPERTYKEY { fmtid = new Guid("a45c254e-df1c-4efd-8020-67d146a850e0"), pid = 14 };
      PROPVARIANT pv;
      store.GetValue(ref key, out pv);
      string name = (pv.vt == 31 && pv.val != IntPtr.Zero) ? Marshal.PtrToStringUni(pv.val) : "音频设备";
      PropVariantClear(ref pv);
      return string.IsNullOrEmpty(name) ? "音频设备" : name;
    } catch {
      return "音频设备";
    }
  }

  private static void AppendDeviceList(StringBuilder sb, int flow) {
    sb.Append("[");
    try {
      var en = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
      string defId = "";
      try {
        IMMDevice dd;
        if (en.GetDefaultAudioEndpoint(flow, 1, out dd) == 0 && dd != null) dd.GetId(out defId);
      } catch {}
      IMMDeviceCollection col;
      if (en.EnumAudioEndpoints(flow, 1, out col) == 0 && col != null) {
        uint count;
        col.GetCount(out count);
        bool first = true;
        for (uint i = 0; i < count; i++) {
          IMMDevice d;
          col.Item(i, out d);
          if (d == null) continue;
          string id;
          d.GetId(out id);
          string name = GetFriendlyName(d);
          if (!first) sb.Append(",");
          first = false;
          sb.Append("{\\"id\\":\\"").Append(Esc(id)).Append("\\",\\"name\\":\\"").Append(Esc(name)).Append("\\",\\"isDefault\\":");
          sb.Append(string.Equals(id, defId, StringComparison.OrdinalIgnoreCase) ? "true}" : "false}");
        }
      }
    } catch {}
    sb.Append("]");
  }

  public static void SetLevel(int flow, int pct) {
    var v = GetEndpointVol(flow);
    if (v == null) return;
    float f = Math.Max(0f, Math.Min(1f, pct / 100f));
    v.SetMasterVolumeLevelScalar(f, Guid.Empty);
    if (pct > 0) v.SetMute(false, Guid.Empty);
  }

  public static void ToggleMute(int flow) {
    var v = GetEndpointVol(flow);
    if (v == null) return;
    bool muted;
    v.GetMute(out muted);
    v.SetMute(!muted, Guid.Empty);
  }

  public static void SetDefaultDevice(string deviceId) {
    if (string.IsNullOrEmpty(deviceId)) return;
    var pc = (IPolicyConfig)(new PolicyConfigClient());
    pc.SetDefaultEndpoint(deviceId, 0);
    pc.SetDefaultEndpoint(deviceId, 1);
    pc.SetDefaultEndpoint(deviceId, 2);
  }

  public static string GetStateJson(int brightness, bool brightnessAvailable) {
    int vol = 50; bool muted = false; bool volAvail = false;
    int micVol = 100; bool micMuted = false; bool micAvail = false;
    try {
      var v = GetEndpointVol(0);
      if (v != null) {
        float l; bool m;
        v.GetMasterVolumeLevelScalar(out l);
        v.GetMute(out m);
        vol = (int)Math.Round(l * 100);
        muted = m;
        volAvail = true;
      }
    } catch {}
    try {
      var mv = GetEndpointVol(1);
      if (mv != null) {
        float l; bool m;
        mv.GetMasterVolumeLevelScalar(out l);
        mv.GetMute(out m);
        micVol = (int)Math.Round(l * 100);
        micMuted = m;
        micAvail = true;
      }
    } catch {}

    var sb = new StringBuilder(512);
    sb.Append("{\\"vol\\":").Append(vol)
      .Append(",\\"muted\\":").Append(muted ? "true" : "false")
      .Append(",\\"volAvail\\":").Append(volAvail ? "true" : "false")
      .Append(",\\"micVol\\":").Append(micVol)
      .Append(",\\"micMuted\\":").Append(micMuted ? "true" : "false")
      .Append(",\\"micAvail\\":").Append(micAvail ? "true" : "false")
      .Append(",\\"bri\\":").Append(brightness)
      .Append(",\\"briAvail\\":").Append(brightnessAvailable ? "true" : "false")
      .Append(",\\"outputs\\":");
    AppendDeviceList(sb, 0);
    sb.Append(",\\"inputs\\":");
    AppendDeviceList(sb, 1);
    sb.Append("}");
    return sb.ToString();
  }
}
"@
Add-Type -TypeDefinition $code -Language CSharp

$script:briVal = 100
$script:briAvail = $false
function Refresh-Brightness {
  try {
    $b = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1
    if ($null -ne $b) {
      $script:briVal = [int]$b.CurrentBrightness
      $script:briAvail = $true
    }
  } catch {
    $script:briAvail = $false
  }
}
function Set-BrightnessLevel([int]$pct) {
  $clamped = [Math]::Max(0, [Math]::Min(100, $pct))
  try {
    $m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1
    if ($null -ne $m) {
      Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$clamped } -ErrorAction Stop | Out-Null
      $script:briVal = $clamped
      $script:briAvail = $true
    }
  } catch {}
}

Refresh-Brightness
[Console]::Out.WriteLine("READY:" + [AuraAudio]::GetStateJson($script:briVal, $script:briAvail))
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $cmd = $line.Trim()
  try {
    if ($cmd -eq "GET") {
      Refresh-Brightness
      [Console]::Out.WriteLine("OK:" + [AuraAudio]::GetStateJson($script:briVal, $script:briAvail))
    } elseif ($cmd.StartsWith("SET:")) {
      [AuraAudio]::SetLevel(0, [int]$cmd.Substring(4))
      [Console]::Out.WriteLine("OK:" + [AuraAudio]::GetStateJson($script:briVal, $script:briAvail))
    } elseif ($cmd -eq "MUTE") {
      [AuraAudio]::ToggleMute(0)
      [Console]::Out.WriteLine("OK:" + [AuraAudio]::GetStateJson($script:briVal, $script:briAvail))
    } elseif ($cmd.StartsWith("SETMIC:")) {
      [AuraAudio]::SetLevel(1, [int]$cmd.Substring(7))
      [Console]::Out.WriteLine("OK:" + [AuraAudio]::GetStateJson($script:briVal, $script:briAvail))
    } elseif ($cmd -eq "MUTEMIC") {
      [AuraAudio]::ToggleMute(1)
      [Console]::Out.WriteLine("OK:" + [AuraAudio]::GetStateJson($script:briVal, $script:briAvail))
    } elseif ($cmd.StartsWith("SETOUT:")) {
      [AuraAudio]::SetDefaultDevice($cmd.Substring(7))
      [Console]::Out.WriteLine("OK:" + [AuraAudio]::GetStateJson($script:briVal, $script:briAvail))
    } elseif ($cmd.StartsWith("SETIN:")) {
      [AuraAudio]::SetDefaultDevice($cmd.Substring(6))
      [Console]::Out.WriteLine("OK:" + [AuraAudio]::GetStateJson($script:briVal, $script:briAvail))
    } elseif ($cmd.StartsWith("SETBRI:")) {
      Set-BrightnessLevel([int]$cmd.Substring(7))
      [Console]::Out.WriteLine("OK:" + [AuraAudio]::GetStateJson($script:briVal, $script:briAvail))
    } elseif ($cmd -eq "QUIT") {
      break
    }
  } catch {
    [Console]::Out.WriteLine("ERR")
  }
}
`;

function createDefaultHubState(): ControlHubState {
  return {
    volume: { level: 50, muted: false, available: false },
    mic: { level: 100, muted: false, available: false },
    brightness: { level: 100, available: false },
    outputs: [],
    inputs: [],
  };
}

export class VolumeService {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private ready = false;
  private hubState: ControlHubState = createDefaultHubState();
  private waiters: Array<(st: ControlHubState) => void> = [];

  private parseHelperPayload(payload: string): void {
    try {
      const raw = JSON.parse(payload) as {
        vol?: number;
        muted?: boolean;
        volAvail?: boolean;
        micVol?: number;
        micMuted?: boolean;
        micAvail?: boolean;
        bri?: number;
        briAvail?: boolean;
        outputs?: AudioEndpointDevice[];
        inputs?: AudioEndpointDevice[];
      };
      const clampPct = (n: unknown, fb: number) =>
        typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fb;
      const cleanList = (arr: unknown): AudioEndpointDevice[] =>
        Array.isArray(arr)
          ? arr
              .filter(
                (x): x is AudioEndpointDevice =>
                  Boolean(x) &&
                  typeof (x as AudioEndpointDevice).id === 'string' &&
                  typeof (x as AudioEndpointDevice).name === 'string'
              )
              .map((x) => ({ id: x.id, name: x.name, isDefault: Boolean(x.isDefault) }))
          : [];

      this.hubState = {
        volume: {
          level: clampPct(raw.vol, this.hubState.volume.level),
          muted: Boolean(raw.muted),
          available: Boolean(raw.volAvail),
        },
        mic: {
          level: clampPct(raw.micVol, this.hubState.mic.level),
          muted: Boolean(raw.micMuted),
          available: Boolean(raw.micAvail),
        },
        brightness: {
          level: clampPct(raw.bri, this.hubState.brightness.level),
          available: Boolean(raw.briAvail),
        },
        outputs: cleanList(raw.outputs),
        inputs: cleanList(raw.inputs),
      };
      this.ready = true;
    } catch {
      // ignore malformed payload
    }
  }

  start(): void {
    if (process.platform !== 'win32' || this.proc) return;
    try {
      const encoded = Buffer.from(AUDIO_HELPER_SCRIPT, 'utf16le').toString('base64');
      const proc = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
        { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }
      );
      this.proc = proc;

      const rl = readline.createInterface({ input: proc.stdout });
      rl.on('line', (line) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('READY:') || trimmed.startsWith('OK:')) {
          const payload = trimmed.slice(trimmed.indexOf(':') + 1);
          this.parseHelperPayload(payload);
        }
        const pending = this.waiters.shift();
        if (pending) pending(this.hubState);
      });

      proc.on('exit', () => {
        this.proc = null;
        this.ready = false;
        while (this.waiters.length > 0) {
          this.waiters.shift()?.(this.hubState);
        }
      });
    } catch {
      this.proc = null;
    }
  }

  getCached(): VolumeStatus {
    return this.hubState.volume;
  }

  getCachedHub(): ControlHubState {
    return this.hubState;
  }

  private sendHubCmd(cmd: string): Promise<ControlHubState> {
    if (!this.proc || !this.ready) {
      return Promise.resolve(this.hubState);
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(onReply);
        if (idx >= 0) this.waiters.splice(idx, 1);
        resolve(this.hubState);
      }, 2200);
      const onReply = (st: ControlHubState) => {
        clearTimeout(timer);
        resolve(st);
      };
      this.waiters.push(onReply);
      try {
        this.proc?.stdin.write(`${cmd}\n`, 'utf8');
      } catch {
        clearTimeout(timer);
        resolve(this.hubState);
      }
    });
  }

  async refresh(): Promise<VolumeStatus> {
    const hub = await this.sendHubCmd('GET');
    return hub.volume;
  }

  refreshHub(): Promise<ControlHubState> {
    return this.sendHubCmd('GET');
  }

  async setLevel(level: number): Promise<VolumeStatus> {
    const clamped = Math.round(Math.max(0, Math.min(100, level)));
    const hub = await this.sendHubCmd(`SET:${clamped}`);
    return hub.volume;
  }

  async toggleMute(): Promise<VolumeStatus> {
    const hub = await this.sendHubCmd('MUTE');
    return hub.volume;
  }

  setMicLevel(level: number): Promise<ControlHubState> {
    const clamped = Math.round(Math.max(0, Math.min(100, level)));
    return this.sendHubCmd(`SETMIC:${clamped}`);
  }

  toggleMicMute(): Promise<ControlHubState> {
    return this.sendHubCmd('MUTEMIC');
  }

  setDefaultOutput(deviceId: string): Promise<ControlHubState> {
    return this.sendHubCmd(`SETOUT:${deviceId}`);
  }

  setDefaultInput(deviceId: string): Promise<ControlHubState> {
    return this.sendHubCmd(`SETIN:${deviceId}`);
  }

  setBrightness(level: number): Promise<ControlHubState> {
    const clamped = Math.round(Math.max(0, Math.min(100, level)));
    return this.sendHubCmd(`SETBRI:${clamped}`);
  }

  dispose(): void {
    if (this.proc) {
      try {
        this.proc.stdin.write('QUIT\n');
      } catch {}
      try {
        this.proc.kill();
      } catch {}
      this.proc = null;
      this.ready = false;
    }
  }
}

export class NetworkService {
  private cached: NetworkStatus = { connected: false, kind: 'offline', name: '未连接' };
  private lastCheck = 0;

  getCached(): NetworkStatus {
    return this.cached;
  }

  refresh(): void {
    const now = Date.now();
    if (now - this.lastCheck < 12_000) return;
    this.lastCheck = now;

    // Fast baseline check from OS interfaces
    const ifaces = os.networkInterfaces();
    let hasExternal = false;
    let hasWifiName = false;
    for (const [name, list] of Object.entries(ifaces)) {
      if (!list) continue;
      for (const addr of list) {
        if (!addr.internal && addr.family === 'IPv4') {
          hasExternal = true;
          if (/wi-?fi|wlan|wireless/i.test(name)) {
            hasWifiName = true;
          }
        }
      }
    }

    if (!hasExternal) {
      this.cached = { connected: false, kind: 'offline', name: '未连接' };
      return;
    }

    if (process.platform !== 'win32') {
      this.cached = {
        connected: true,
        kind: hasWifiName ? 'wifi' : 'ethernet',
        name: hasWifiName ? 'Wi-Fi' : '有线网络',
      };
      return;
    }

    // Query real Wi-Fi SSID asynchronously via netsh (non-blocking)
    execFile(
      'netsh',
      ['wlan', 'show', 'interfaces'],
      { windowsHide: true, timeout: 2500 },
      (err, stdout) => {
        if (!err && stdout) {
          const stateConnected = /State\s*:\s*connected|状态\s*:\s*已连接/i.test(stdout);
          const ssidMatch = /^\s*SSID\s*:\s*(.+)$/im.exec(stdout);
          if (stateConnected && ssidMatch && ssidMatch[1].trim()) {
            this.cached = {
              connected: true,
              kind: 'wifi',
              name: ssidMatch[1].trim(),
            };
            return;
          }
        }
        this.cached = {
          connected: true,
          kind: hasWifiName ? 'wifi' : 'ethernet',
          name: hasWifiName ? 'Wi-Fi' : '以太网',
        };
      }
    );
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export function resolveStackFolderPath(configuredPath: string): string {
  if (configuredPath && fs.existsSync(configuredPath)) {
    return configuredPath;
  }
  try {
    return app.getPath('downloads');
  } catch {
    return path.join(os.homedir(), 'Downloads');
  }
}

export async function readFolderStack(configuredPath: string): Promise<FolderStackView> {
  const folderPath = resolveStackFolderPath(configuredPath);
  const folderName = path.basename(folderPath) || '下载';

  let dirEntries: fs.Dirent[];
  try {
    dirEntries = await fsp.readdir(folderPath, { withFileTypes: true });
  } catch {
    return { folderPath, folderName, items: [] };
  }

  const statList: Array<{
    name: string;
    fullPath: string;
    isDirectory: boolean;
    size: number;
    mtimeMs: number;
  }> = [];

  for (const entry of dirEntries) {
    const lower = entry.name.toLowerCase();
    if (
      entry.name.startsWith('.') ||
      entry.name.startsWith('~$') ||
      lower === 'desktop.ini' ||
      lower === 'thumbs.db'
    ) {
      continue;
    }
    const fullPath = path.join(folderPath, entry.name);
    try {
      const st = await fsp.stat(fullPath);
      statList.push({
        name: entry.name,
        fullPath,
        isDirectory: entry.isDirectory(),
        size: st.size,
        mtimeMs: st.mtimeMs,
      });
    } catch {
      // skip inaccessible
    }
  }

  statList.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const top = statList.slice(0, 16);

  const items: FolderStackItem[] = [];
  for (const entry of top) {
    const iconDataUrl = await getFileIconDataUrl(entry.fullPath);
    items.push({
      name: entry.name,
      fullPath: entry.fullPath,
      isDirectory: entry.isDirectory,
      sizeLabel: entry.isDirectory ? '文件夹' : formatBytes(entry.size),
      modifiedAt: entry.mtimeMs,
      iconDataUrl,
    });
  }

  return { folderPath, folderName, items };
}

export function resolveDesktopPaths(): { userDesktopPath: string; publicDesktopPath: string } {
  let userDesktopPath = '';
  try {
    userDesktopPath = app.getPath('desktop');
  } catch {
    userDesktopPath = path.join(os.homedir(), 'Desktop');
  }
  const publicDesktopPath =
    process.platform === 'win32'
      ? path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop')
      : '';
  return { userDesktopPath, publicDesktopPath };
}

const SHORTCUT_EXTS = new Set(['.lnk', '.url', '.appref-ms', '.exe']);

function expandWinEnvVars(rawPath: string): string {
  return rawPath
    .trim()
    .replace(/^"|"$/g, '')
    .replace(/%([^%]+)%/g, (match, varName: string) => {
      const val = process.env[varName] ?? process.env[varName.toUpperCase()];
      return val ?? match;
    });
}

function parseUrlIconFile(urlFilePath: string): string | null {
  try {
    const buf = fs.readFileSync(urlFilePath);
    const raw =
      buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe
        ? buf.toString('utf16le')
        : buf.toString('utf8');
    const m = /^\s*IconFile\s*=\s*(.+)$/im.exec(raw);
    if (m && m[1]) {
      const candidate = expandWinEnvVars(m[1]);
      if (candidate && fs.existsSync(candidate)) return candidate;
    }
  } catch {
    // ignore
  }
  return null;
}

function resolveShortcutIconSource(
  fullPath: string,
  link: Electron.ShortcutDetails
): { path: string; iconIndex: number } {
  // 1. Prefer explicit custom IconLocation (.ico / .png / .exe) if present and not generic shell32/imageres
  if (link.icon) {
    const expandedIcon = expandWinEnvVars(link.icon);
    const iconBase = path.basename(expandedIcon).toLowerCase();
    if (
      expandedIcon &&
      iconBase !== 'shell32.dll' &&
      iconBase !== 'imageres.dll' &&
      fs.existsSync(expandedIcon)
    ) {
      return { path: expandedIcon, iconIndex: link.iconIndex ?? 0 };
    }
  }
  // 2. Prefer real target .exe (gives crisp app icon with zero Windows shortcut-arrow overlay)
  if (link.target) {
    const expandedTarget = expandWinEnvVars(link.target);
    if (expandedTarget && fs.existsSync(expandedTarget)) {
      return { path: expandedTarget, iconIndex: 0 };
    }
  }
  return { path: fullPath, iconIndex: 0 };
}

let inFlightDrawer: Promise<DesktopDrawerView> | null = null;
let cachedDrawerView: { at: number; view: DesktopDrawerView } | null = null;

async function mapBatched<T, R>(items: T[], batchSize: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const chunk = await Promise.all(slice.map(fn));
    results.push(...chunk);
  }
  return results;
}

export async function readDesktopDrawer(): Promise<DesktopDrawerView> {
  const now = Date.now();
  if (cachedDrawerView && now - cachedDrawerView.at < 2500) {
    return cachedDrawerView.view;
  }
  if (inFlightDrawer) {
    return inFlightDrawer;
  }

  inFlightDrawer = (async () => {
    const { userDesktopPath, publicDesktopPath } = resolveDesktopPaths();
    const dirs: Array<{ dir: string; source: 'user' | 'public' }> = [];
    if (userDesktopPath && fs.existsSync(userDesktopPath)) {
      dirs.push({ dir: userDesktopPath, source: 'user' });
    }
    if (
      publicDesktopPath &&
      publicDesktopPath.toLowerCase() !== userDesktopPath.toLowerCase() &&
      fs.existsSync(publicDesktopPath)
    ) {
      dirs.push({ dir: publicDesktopPath, source: 'public' });
    }

    interface RawEntry {
      name: string;
      fullPath: string;
      targetPath: string;
      targetArgs?: string;
      iconSourcePath: string;
      iconIndex: number;
      kind: 'shortcut' | 'file' | 'folder';
      extLabel: string;
      source: 'user' | 'public';
    }

    const rawShortcuts: RawEntry[] = [];
    const rawFiles: RawEntry[] = [];
    const seenShortcuts = new Set<string>();
    const seenFiles = new Set<string>();

    for (const { dir, source } of dirs) {
      let entries: fs.Dirent[];
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        const lower = entry.name.toLowerCase();
        if (
          entry.name.startsWith('.') ||
          entry.name.startsWith('~$') ||
          lower === 'desktop.ini' ||
          lower === 'thumbs.db'
        ) {
          continue;
        }

        const fullPath = path.join(dir, entry.name);
        const ext = path.extname(entry.name).toLowerCase();
        const isDir = entry.isDirectory();

        if (!isDir && SHORTCUT_EXTS.has(ext)) {
          const displayName = path.basename(entry.name, ext).trim() || entry.name;
          const dedupeKey = displayName.toLowerCase();
          if (seenShortcuts.has(dedupeKey) || rawShortcuts.length >= 120) continue;
          seenShortcuts.add(dedupeKey);

          let targetPath = fullPath;
          let targetArgs: string | undefined;
          let iconSourcePath = fullPath;
          let iconIndex = 0;

          if (ext === '.lnk' && process.platform === 'win32') {
            try {
              const link = shell.readShortcutLink(fullPath);
              const resolvedTarget = link.target ? expandWinEnvVars(link.target) : '';
              if (resolvedTarget && fs.existsSync(resolvedTarget)) {
                targetPath = resolvedTarget;
                targetArgs = link.args || undefined;
              }
              const iconSrc = resolveShortcutIconSource(fullPath, link);
              iconSourcePath = iconSrc.path;
              iconIndex = iconSrc.iconIndex;
            } catch {
              // keep .lnk path
            }
          } else if (ext === '.url') {
            const urlIcon = parseUrlIconFile(fullPath);
            if (urlIcon) iconSourcePath = urlIcon;
          }

          rawShortcuts.push({
            name: displayName,
            fullPath,
            targetPath,
            targetArgs,
            iconSourcePath,
            iconIndex,
            kind: 'shortcut',
            extLabel: ext === '.exe' ? '程序' : '快捷方式',
            source,
          });
        } else if (source === 'user') {
          const dedupeKey = lower;
          if (seenFiles.has(dedupeKey) || rawFiles.length >= 60) continue;
          seenFiles.add(dedupeKey);
          rawFiles.push({
            name: entry.name,
            fullPath,
            targetPath: fullPath,
            iconSourcePath: fullPath,
            iconIndex: 0,
            kind: isDir ? 'folder' : 'file',
            extLabel: isDir ? '文件夹' : ext ? ext.slice(1).toUpperCase() : '文件',
            source,
          });
        }
      }
    }

    const toItem = async (raw: RawEntry): Promise<DesktopDrawerItem> => ({
      name: raw.name,
      fullPath: raw.fullPath,
      targetPath: raw.targetPath,
      targetArgs: raw.targetArgs,
      kind: raw.kind,
      extLabel: raw.extLabel,
      source: raw.source,
      iconDataUrl: await getFileIconDataUrl(raw.iconSourcePath, {
        appName: raw.name,
        iconIndex: raw.iconIndex,
      }),
    });

    const [shortcuts, files] = await Promise.all([
      mapBatched(rawShortcuts, 10, toItem),
      mapBatched(rawFiles, 10, toItem),
    ]);

    shortcuts.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    files.sort((a, b) => {
      if (a.kind === 'folder' && b.kind !== 'folder') return -1;
      if (a.kind !== 'folder' && b.kind === 'folder') return 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });

    const view: DesktopDrawerView = {
      userDesktopPath,
      publicDesktopPath,
      shortcuts,
      files,
    };
    cachedDrawerView = { at: Date.now(), view };
    return view;
  })().finally(() => {
    inFlightDrawer = null;
  });

  return inFlightDrawer;
}

const WIN_SETTINGS_URI: Record<WinSettingsPage, string> = {
  home: 'ms-settings:',
  network: 'ms-settings:network',
  bluetooth: 'ms-settings:bluetooth',
  sound: 'ms-settings:sound',
  mixer: 'ms-settings:apps-volume',
  display: 'ms-settings:display',
  nightlight: 'ms-settings:nightlight',
  power: 'ms-settings:powersleep',
  accessibility: 'ms-settings:easeofaccess',
};

export function isValidWinSettingsPage(val: unknown): val is WinSettingsPage {
  return typeof val === 'string' && Object.prototype.hasOwnProperty.call(WIN_SETTINGS_URI, val);
}

export function openWindowsSystemSettings(page: WinSettingsPage): void {
  const uri = WIN_SETTINGS_URI[page];
  if (uri) {
    void shell.openExternal(uri);
  }
}

export function runWindowsQuickAction(action: WinQuickAction): void {
  if (process.platform !== 'win32') return;
  if (action === 'quickSettings') {
    setTimeout(() => win32.openWindowsQuickSettings(), 110);
  } else if (action === 'project') {
    try {
      const child = spawn('DisplaySwitch.exe', [], { detached: true, stdio: 'ignore' });
      child.unref();
    } catch {
      void shell.openExternal('ms-settings:display');
    }
  } else if (action === 'screenshot') {
    setTimeout(() => {
      void shell.openExternal('ms-screenclip:');
    }, 110);
  }
}

export function openWindowsTaskManager(): void {
  if (process.platform !== 'win32') return;
  const child = spawn('taskmgr.exe', [], { detached: true, stdio: 'ignore' });
  child.unref();
}

const WIN_RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const WIN_STARTUP_APPROVED_KEY =
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run';
const WIN_RUN_VALUE_NAME = 'com.auradesk.app';

function isTempExtractPath(filePath: string): boolean {
  const norm = path.normalize(filePath).toLowerCase();
  const tmpDir = path.normalize(os.tmpdir()).toLowerCase();
  return (
    (Boolean(tmpDir) && norm.startsWith(tmpDir)) ||
    norm.includes('\\appdata\\local\\temp\\')
  );
}

export function resolveAutoLaunchExePath(): {
  exePath: string;
  isPortable: boolean;
  isTempPath: boolean;
} {
  const portableEnv = process.env.PORTABLE_EXECUTABLE_FILE?.trim();
  if (portableEnv && fs.existsSync(portableEnv)) {
    const clean = path.normalize(portableEnv);
    return {
      exePath: clean,
      isPortable: true,
      isTempPath: isTempExtractPath(clean),
    };
  }
  const execPath = path.normalize(process.execPath);
  return {
    exePath: execPath,
    isPortable: Boolean(portableEnv),
    isTempPath: isTempExtractPath(execPath),
  };
}

function execRegAsync(args: string[]): Promise<{ ok: boolean; stdout: string }> {
  return new Promise((resolve) => {
    execFile(
      'reg.exe',
      args,
      { windowsHide: true, timeout: 4000, encoding: 'utf8' },
      (err, stdout) => {
        resolve({ ok: !err, stdout: typeof stdout === 'string' ? stdout : '' });
      }
    );
  });
}

function parseRegQueryValue(stdout: string, valueName: string): string | null {
  const lines = stdout.split(/\r?\n/);
  const lowerTarget = valueName.toLowerCase();
  for (const line of lines) {
    const m = line.match(/^\s*(\S+)\s+REG_(?:SZ|EXPAND_SZ|BINARY)\s+(.*)$/i);
    if (m && m[1].toLowerCase() === lowerTarget) {
      return m[2].trim();
    }
  }
  return null;
}

function stripOuterQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('"')) {
    const closeIdx = trimmed.indexOf('"', 1);
    if (closeIdx > 1) return trimmed.slice(1, closeIdx);
  }
  return trimmed;
}

export async function syncAutoLaunch(enabled: boolean): Promise<void> {
  // Never mutate the user's real Windows Startup registry during automated tests or unpackaged dev runs
  if (process.env.AURADESK_TEST_MODE === '1' || !app.isPackaged) {
    return;
  }

  const { exePath, isTempPath } = resolveAutoLaunchExePath();

  if (process.platform === 'win32') {
    if (enabled) {
      if (!exePath || isTempPath || !fs.existsSync(exePath)) {
        return;
      }
      const quoted = `"${exePath}"`;
      await execRegAsync([
        'add',
        WIN_RUN_KEY,
        '/v',
        WIN_RUN_VALUE_NAME,
        '/t',
        'REG_SZ',
        '/d',
        quoted,
        '/f',
      ]);
      // Clear any stale disabled flag in StartupApproved\Run so Windows executes it at login
      await execRegAsync([
        'delete',
        WIN_STARTUP_APPROVED_KEY,
        '/v',
        WIN_RUN_VALUE_NAME,
        '/f',
      ]);
    } else {
      await execRegAsync(['delete', WIN_RUN_KEY, '/v', WIN_RUN_VALUE_NAME, '/f']);
    }
    return;
  }

  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: exePath,
    });
  } catch {
    // ignore
  }
}

export async function getAutoLaunchStatus(configEnabled: boolean): Promise<AutoLaunchStatus> {
  const { exePath, isPortable, isTempPath } = resolveAutoLaunchExePath();
  const pathExists = Boolean(exePath && fs.existsSync(exePath));

  if (!app.isPackaged) {
    return {
      enabled: configEnabled,
      effectivePath: exePath,
      isPortable,
      isPackaged: false,
      pathExists,
      registryValue: null,
      disabledBySystem: false,
      healthy: !configEnabled,
      message: configEnabled
        ? '当前为开发模式，打包运行便携版或安装版后将自动写入系统自启动项'
        : '未开启开机自启动',
    };
  }

  if (process.platform !== 'win32') {
    const info = app.getLoginItemSettings();
    return {
      enabled: configEnabled,
      effectivePath: exePath,
      isPortable: false,
      isPackaged: true,
      pathExists,
      registryValue: info.openAtLogin ? exePath : null,
      disabledBySystem: false,
      healthy: info.openAtLogin === configEnabled,
      message: configEnabled ? `开机自启动已启用：${exePath}` : '未开启开机自启动',
    };
  }

  const runRes = await execRegAsync(['query', WIN_RUN_KEY, '/v', WIN_RUN_VALUE_NAME]);
  const regRaw = runRes.ok ? parseRegQueryValue(runRes.stdout, WIN_RUN_VALUE_NAME) : null;
  const regPath = regRaw ? stripOuterQuotes(regRaw) : null;

  const approvedRes = await execRegAsync([
    'query',
    WIN_STARTUP_APPROVED_KEY,
    '/v',
    WIN_RUN_VALUE_NAME,
  ]);
  const approvedHex = approvedRes.ok
    ? parseRegQueryValue(approvedRes.stdout, WIN_RUN_VALUE_NAME)
    : null;
  // In Windows StartupApproved binary blob, an odd first byte (e.g. 03, 01, 07) means disabled by user/OS
  const firstByte = approvedHex && approvedHex.length >= 2 ? Number.parseInt(approvedHex.slice(0, 2), 16) : 0;
  const disabledBySystem = Boolean(approvedHex && Number.isFinite(firstByte) && (firstByte & 1) === 1);

  if (!configEnabled) {
    return {
      enabled: false,
      effectivePath: exePath,
      isPortable,
      isPackaged: true,
      pathExists,
      registryValue: regPath,
      disabledBySystem: false,
      healthy: true,
      message: '未开启开机自启动',
    };
  }

  const regExists = Boolean(regPath && fs.existsSync(regPath));
  const regIsTemp = Boolean(regPath && isTempExtractPath(regPath));
  const regMatches =
    Boolean(regPath) && path.normalize(regPath!).toLowerCase() === exePath.toLowerCase();

  if (disabledBySystem) {
    return {
      enabled: true,
      effectivePath: exePath,
      isPortable,
      isPackaged: true,
      pathExists,
      registryValue: regPath,
      disabledBySystem: true,
      healthy: false,
      message: 'Windows 任务管理器已禁用 AuraDesk 启动项，点击「立即修复」重新启用',
    };
  }

  if (isTempPath) {
    return {
      enabled: true,
      effectivePath: exePath,
      isPortable,
      isPackaged: true,
      pathExists,
      registryValue: regPath,
      disabledBySystem: false,
      healthy: false,
      message: '当前从系统临时目录运行，请移至固定文件夹（如 D:\\AuraDesk）后再开启自启动',
    };
  }

  if (!regPath || regIsTemp || !regExists || !regMatches) {
    return {
      enabled: true,
      effectivePath: exePath,
      isPortable,
      isPackaged: true,
      pathExists,
      registryValue: regPath,
      disabledBySystem: false,
      healthy: false,
      message: regIsTemp
        ? '检测到旧版临时路径启动项已失效，点击「立即修复」更新为当前可执行路径'
        : '系统启动项未同步到当前路径，点击「立即修复」重新注册',
    };
  }

  return {
    enabled: true,
    effectivePath: exePath,
    isPortable,
    isPackaged: true,
    pathExists: true,
    registryValue: regPath,
    disabledBySystem: false,
    healthy: true,
    message: `已生效${isPortable ? '（便携版）' : ''} · ${exePath}`,
  };
}
