import os from 'node:os';
import type { SystemTelemetry } from '../shared/types';
import type { NetworkService, VolumeService } from './systemControls';
import { win32 } from './win32';

interface CpuSnapshot {
  idle: number;
  total: number;
}

function sampleCpu(): CpuSnapshot {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  return { idle, total };
}

export class TelemetryService {
  private prevCpu: CpuSnapshot = sampleCpu();

  constructor(
    private readonly network: NetworkService,
    private readonly volume: VolumeService
  ) {}

  collect(): SystemTelemetry {
    const nextCpu = sampleCpu();
    const idleDelta = nextCpu.idle - this.prevCpu.idle;
    const totalDelta = nextCpu.total - this.prevCpu.total;
    this.prevCpu = nextCpu;

    const cpuPercent =
      totalDelta > 0
        ? Math.min(100, Math.max(0, Math.round((1 - idleDelta / totalDelta) * 100)))
        : 0;

    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = Math.max(0, totalMem - freeMem);
    const memPercent = totalMem > 0 ? Math.round((usedMem / totalMem) * 100) : 0;

    const power = win32.getPowerStatus();
    const fg = win32.getForegroundInfo();
    this.network.refresh();

    return {
      cpuPercent,
      memPercent,
      memUsedGb: Number((usedMem / 1024 ** 3).toFixed(1)),
      memTotalGb: Number((totalMem / 1024 ** 3).toFixed(1)),
      batteryPercent: power.batteryPercent,
      batteryCharging: power.batteryCharging,
      uptimeMinutes: Math.floor(os.uptime() / 60),
      activeAppName: fg.appName || '桌面',
      activeWindowTitle: fg.windowTitle,
      activeHwnd: fg.hwnd,
      network: this.network.getCached(),
      volume: this.volume.getCached(),
    };
  }
}
