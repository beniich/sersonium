import type http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import type { FleetAlert, FleetVehicle } from '../../../src/data/geoFlotte';
import { verifyAccessToken } from './jwt';

let ioInstance: SocketIOServer | null = null;

function isSameOriginAllowed(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true;
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

export function attachFleetSocketServer(httpServer: http.Server): SocketIOServer {
  if (ioInstance) return ioInstance;

  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    allowRequest: (req, callback) => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      const host =
        (typeof req.headers['x-forwarded-host'] === 'string'
          ? req.headers['x-forwarded-host']
          : req.headers.host) || undefined;
      if (isSameOriginAllowed(origin, host)) {
        callback(null, true);
      } else {
        callback('Origin not allowed', false);
      }
    },
  });

  io.use((socket, next) => {
    const rawAuthToken =
      typeof socket.handshake.auth?.token === 'string'
        ? socket.handshake.auth.token
        : typeof socket.handshake.headers.authorization === 'string' &&
            socket.handshake.headers.authorization.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7).trim()
          : '';

    if (!rawAuthToken) {
      next(new Error('Unauthorized: missing access token'));
      return;
    }

    const decoded = verifyAccessToken(rawAuthToken);
    if (!decoded || !decoded.tenantId) {
      next(new Error('Unauthorized: invalid or expired token'));
      return;
    }

    socket.data.userId = decoded.sub;
    socket.data.tenantId = decoded.tenantId;
    socket.data.role = decoded.role;
    next();
  });

  io.on('connection', (socket) => {
    const tenantId = typeof socket.data.tenantId === 'string' ? socket.data.tenantId : '';
    if (!tenantId) {
      socket.disconnect(true);
      return;
    }
    void socket.join(`tenant:${tenantId}`);
    socket.emit('fleet:connected', {
      tenantId,
      connectedAt: new Date().toISOString(),
    });
  });

  ioInstance = io;
  return io;
}

export function emitFleetTelemetry(
  tenantId: string,
  payload: {
    vehicles: FleetVehicle[];
    generatedAlerts?: FleetAlert[];
    lastTickAt: string;
    source?: string;
  }
): void {
  if (!ioInstance || !tenantId) return;
  ioInstance.to(`tenant:${tenantId}`).emit('fleet:telemetry', payload);
  if (payload.generatedAlerts && payload.generatedAlerts.length > 0) {
    ioInstance.to(`tenant:${tenantId}`).emit('fleet:alert', {
      alerts: payload.generatedAlerts,
      lastTickAt: payload.lastTickAt,
    });
  }
}

export function emitFleetDbSnapshot(
  tenantId: string,
  payload: {
    snapshot: import('../../src/utils/fleetDatabase').FleetDatabaseSnapshotSummary;
    recordedAt: string;
    nextCaptureAt: string | null;
    trigger: import('../../src/utils/fleetDatabase').FleetSnapshotTrigger;
  }
): void {
  if (!ioInstance || !tenantId) return;
  ioInstance.to(`tenant:${tenantId}`).emit('fleet:db_snapshot', payload);
}

export async function closeFleetSocketServer(): Promise<void> {
  if (!ioInstance) return;
  const current = ioInstance;
  ioInstance = null;
  await new Promise<void>((resolve) => {
    current.close(() => resolve());
  });
}
